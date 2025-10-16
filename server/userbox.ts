import axios, { AxiosInstance } from "axios";
import dotenv from "dotenv";
import path from "path";

// Ensure env from Searcher-telegram-bot/.env is loaded even if import order differs
dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), "Searcher-telegram-bot/.env") });

let USERBOX_URL = process.env.USERBOX_URL as string | undefined;
let USERBOX_BEARER_TOKEN = process.env.USERBOX_BEARER_TOKEN as string | undefined;
const MAX_SEARCH_SOURCES = parseInt(process.env.MAX_SEARCH_SOURCES || "5", 10);

function createClient(): AxiosInstance {
  if (!USERBOX_URL || !/^https?:\/\//i.test(USERBOX_URL)) {
    throw new Error("USERBOX_URL is not set or invalid. Configure it in Searcher-telegram-bot/.env");
  }
  if (!USERBOX_BEARER_TOKEN) {
    throw new Error("USERBOX_BEARER_TOKEN is not set. Configure it in Searcher-telegram-bot/.env");
  }
  console.log(`[userbox] init baseURL=${USERBOX_URL}`);
  const api = axios.create({ baseURL: USERBOX_URL });
  api.interceptors.request.use((config) => {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${USERBOX_BEARER_TOKEN}`;
    console.log(`[userbox] -> ${config.method?.toUpperCase()} ${config.baseURL}${config.url} params=${JSON.stringify(config.params || {})}`);
    return config;
  });
  return api;
}

const api = createClient();

const phoneFieldCandidates = ["phone", "phones", "mobile"]; 
const emailFieldCandidates = ["email", "emails", "mail"]; 

function extractName(entry: any): string | null {
  if (entry.full_name) return String(entry.full_name).trim();
  if (entry.fio) return String(entry.fio).trim();
  if (entry.contact_person) return String(entry.contact_person).trim();
  if (entry.name) {
    const n = String(entry.name).trim();
    if (n.split(/\s+/).length >= 2) return n;
  }
  const first = entry.first_name?.trim() || (entry.name ? String(entry.name).trim() : null);
  const middle = entry.middle_name?.trim() || null;
  const last = entry.last_name?.trim() || entry.surname?.trim() || null;
  const parts: string[] = [];
  if (first) parts.push(first);
  if (middle) parts.push(middle);
  if (last) parts.push(last);
  if (parts.length) return parts.join(" ");
  if (entry.surname) return String(entry.surname).trim();
  if (entry.last_name) return String(entry.last_name).trim();
  return null;
}

async function getSchemaFields(database: string, collection: string) {
  try {
    const { data } = await api.get(`/v1/${database}/${collection}/schema`);
    const fields = Object.keys(data?.data?.properties || {}).map((f) => f.toLowerCase());
    return {
      hasPhone: phoneFieldCandidates.some((f) => fields.includes(f)),
      hasEmail: emailFieldCandidates.some((f) => fields.includes(f)),
    };
  } catch (e: any) {
    console.error(`[userbox] schema error ${database}/${collection}:`, e?.response?.data || e.message || e);
    return { hasPhone: false, hasEmail: false };
  }
}

async function performParallelSearch(sources: { database: string; collection: string }[], query: string) {
  if (sources.length === 0) {
    return { phone: [] as string[], email: [] as string[], name: [] as string[], balanceError: null as any };
  }
  const searchPromises = sources.map((s) => api.get(`/v1/${s.database}/${s.collection}/search`, { params: { q: query } }));
  const results = await Promise.allSettled(searchPromises);
  const phoneArray: string[] = [];
  const emailArray: string[] = [];
  const namesArray: string[] = [];
  for (const r of results) {
    if (r.status === "rejected") {
      const err: any = r.reason;
      if (err?.response?.data?.error?.code === 4) {
        console.warn(`[userbox] balance empty while searching '${query}'`);
        return { balanceError: { found: false, error: true, message: "Баланс пустой" }, phone: [], email: [], name: [] };
      }
      console.warn(`[userbox] search rejected '${query}':`, err?.response?.data || err.message || err);
      continue;
    }
    const items = (r.value.data?.data?.items || []) as any[];
    console.log(`[userbox] search ok '${query}', items=${items.length}`);
    for (const entry of items) {
      const phone = entry.phone || entry.phones || entry.mobile || null;
      const email = entry.email || entry.emails || entry.mail || null;
      const name = extractName(entry);
      if (phone) phoneArray.push(String(phone));
      if (email) emailArray.push(String(email));
      if (name) namesArray.push(String(name));
    }
  }
  console.log(`[userbox] aggregated for '${query}': phones=${phoneArray.length}, emails=${emailArray.length}, names=${namesArray.length}`);
  return { phone: phoneArray, email: emailArray, name: namesArray, balanceError: null };
}

export async function findContactSmart(query: string) {
  console.log(`[userbox] findContactSmart q='${query}'`);
  const explain = await api.get(`/v1/explain`, { params: { q: query } });
  const count: number = explain.data?.data?.count || 0;
  console.log(`[userbox] explain count=${count}`);
  if (count === 0) return { found: false };
  const allSources = (explain.data?.data?.items || []).map((i: any) => ({ database: i.source.database, collection: i.source.collection }));
  const schemaInfos = await Promise.all(
    allSources.map(async (src: any) => ({ ...src, ...(await getSchemaFields(src.database, src.collection)) }))
  );
  const phoneSources = schemaInfos.filter((s: any) => s.hasPhone).slice(0, MAX_SEARCH_SOURCES);
  console.log(`[userbox] phoneSources=${phoneSources.length} MAX=${MAX_SEARCH_SOURCES}`);
  let results = await performParallelSearch(phoneSources, query);
  if (results.balanceError) return results.balanceError;
  if (results.phone.length > 0) return { found: true, result: { phone: results.phone, email: results.email, name: results.name } };
  const emailSources = schemaInfos.filter((s: any) => s.hasEmail).slice(0, MAX_SEARCH_SOURCES);
  const known = new Set(phoneSources.map((s: any) => `${s.database}/${s.collection}`));
  const uniqueEmailSources = emailSources.filter((s: any) => !known.has(`${s.database}/${s.collection}`));
  console.log(`[userbox] emailSources=${emailSources.length} unique=${uniqueEmailSources.length}`);
  if (uniqueEmailSources.length > 0) {
    const r2 = await performParallelSearch(uniqueEmailSources, query);
    if (r2.balanceError) return r2.balanceError;
    results.email.push(...r2.email);
    results.name.push(...r2.name);
  }
  if (results.email.length > 0) return { found: true, result: { email: results.email, phone: [], name: results.name } };
  console.log(`[userbox] nothing found for '${query}'`);
  return { found: false };
}


