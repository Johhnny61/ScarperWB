import axios, { AxiosInstance } from "axios";

const USERBOX_URL = process.env.USERBOX_URL as string;
const USERBOX_BEARER_TOKEN = process.env.USERBOX_BEARER_TOKEN as string;
const MAX_SEARCH_SOURCES = parseInt(process.env.MAX_SEARCH_SOURCES || "5", 10);

function createClient(): AxiosInstance {
  const api = axios.create({ baseURL: USERBOX_URL });
  api.interceptors.request.use((config) => {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${USERBOX_BEARER_TOKEN}`;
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
    console.error(`Error schema ${database}/${collection}:`, e.message || e);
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
        return { balanceError: { found: false, error: true, message: "Баланс пустой" }, phone: [], email: [], name: [] };
      }
      continue;
    }
    const items = (r.value.data?.data?.items || []) as any[];
    for (const entry of items) {
      const phone = entry.phone || entry.phones || entry.mobile || null;
      const email = entry.email || entry.emails || entry.mail || null;
      const name = extractName(entry);
      if (phone) phoneArray.push(String(phone));
      if (email) emailArray.push(String(email));
      if (name) namesArray.push(String(name));
    }
  }
  return { phone: phoneArray, email: emailArray, name: namesArray, balanceError: null };
}

export async function findContactSmart(query: string) {
  const explain = await api.get(`/v1/explain`, { params: { q: query } });
  const count: number = explain.data?.data?.count || 0;
  if (count === 0) return { found: false };
  const allSources = (explain.data?.data?.items || []).map((i: any) => ({ database: i.source.database, collection: i.source.collection }));
  const schemaInfos = await Promise.all(
    allSources.map(async (src: any) => ({ ...src, ...(await getSchemaFields(src.database, src.collection)) }))
  );
  const phoneSources = schemaInfos.filter((s: any) => s.hasPhone).slice(0, MAX_SEARCH_SOURCES);
  let results = await performParallelSearch(phoneSources, query);
  if (results.balanceError) return results.balanceError;
  if (results.phone.length > 0) return { found: true, result: { phone: results.phone, email: results.email, name: results.name } };
  const emailSources = schemaInfos.filter((s: any) => s.hasEmail).slice(0, MAX_SEARCH_SOURCES);
  const known = new Set(phoneSources.map((s: any) => `${s.database}/${s.collection}`));
  const uniqueEmailSources = emailSources.filter((s: any) => !known.has(`${s.database}/${s.collection}`));
  if (uniqueEmailSources.length > 0) {
    const r2 = await performParallelSearch(uniqueEmailSources, query);
    if (r2.balanceError) return r2.balanceError;
    results.email.push(...r2.email);
    results.name.push(...r2.name);
  }
  if (results.email.length > 0) return { found: true, result: { email: results.email, phone: [], name: results.name } };
  return { found: false };
}


