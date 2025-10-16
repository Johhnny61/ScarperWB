import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQuery } from "@tanstack/react-query";

export default function Contacts() {
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [innHeader, setInnHeader] = useState<string>("");
  const [sample, setSample] = useState<any[]>([]);
  const [uploading, setUploading] = useState(false);
  const [running, setRunning] = useState(false);
  const [testQuery, setTestQuery] = useState("");
  const [testResult, setTestResult] = useState<any | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [jobStatus, setJobStatus] = useState<any | null>(null);

  const { data: configs = [] } = useQuery<any[]>({ queryKey: ["/api/configs"] });
  const { data: sessions = [] } = useQuery<any[]>({ queryKey: ["/api/sessions"] });

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const resp = await fetch('/api/contacts/upload', { method: 'POST', body: form });
      const data = await resp.json();
      setHeaders(data.headers || []);
      setSample(data.sample || []);
    } finally {
      setUploading(false);
    }
  };

  const handleRunFromConfig = async () => {
    setRunning(true);
    try {
      await fetch('/api/contacts/search', { method: 'POST' });
    } finally {
      setRunning(false);
    }
  };

  const handleRunUploaded = async () => {
    if (!innHeader || sample.length === 0) return;
    setRunning(true);
    try {
      const resp = await fetch('/api/contacts/search/uploaded/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: sample, innHeader })
      });
      const data = await resp.json();
      setJobId(data.jobId);
      // start polling
      const poll = async () => {
        if (!data.jobId) return;
        const s = await fetch(`/api/contacts/uploaded/${data.jobId}/status`);
        const st = await s.json();
        setJobStatus(st);
        if (st.status === 'running') {
          setTimeout(poll, 1000);
        } else {
          setRunning(false);
        }
      };
      poll();
    } catch {
      setRunning(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <Card>
          <CardHeader>
            <CardTitle>Поиск контактов</CardTitle>
            <CardDescription>Загрузите XLSX или запустите по последней сессии конфигурации</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <div className="font-medium">Тестовый запрос</div>
              <div className="flex items-center gap-3">
                <Input placeholder="ИНН или название" value={testQuery} onChange={(e) => setTestQuery(e.target.value)} />
                <Button
                  onClick={async () => {
                    setTestResult(null);
                    const resp = await fetch(`/api/contacts/test?q=${encodeURIComponent(testQuery)}`);
                    const data = await resp.json();
                    setTestResult(data);
                  }}
                  disabled={!testQuery}
                >
                  Тест
                </Button>
              </div>
              {testResult && (
                <div className="text-sm text-muted-foreground">
                  {JSON.stringify(testResult)}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-medium">Режим: по конфигурации</div>
              <div className="flex gap-2">
                <Button onClick={handleRunFromConfig} disabled={running}>
                  {running ? 'Запуск...' : 'Запустить по последней сессии'}
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="font-medium">Режим: загрузка XLSX</div>
              <div className="flex items-center gap-3">
                <Input type="file" accept=".xlsx,.xls" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                <Button onClick={handleUpload} disabled={!file || uploading}>{uploading ? 'Загрузка...' : 'Загрузить'}</Button>
              </div>

              {headers.length > 0 && (
                <div className="flex items-center gap-3">
                  <div className="text-sm text-muted-foreground">Колонка с ИНН:</div>
                  <Select value={innHeader} onValueChange={setInnHeader}>
                    <SelectTrigger className="w-[240px]"><SelectValue placeholder="Выберите заголовок" /></SelectTrigger>
                    <SelectContent>
                      {headers.map(h => <SelectItem key={h} value={h}>{h}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Button onClick={handleRunUploaded} disabled={!innHeader || running}>{running ? 'Поиск...' : 'Запустить поиск'}</Button>
                  {jobId && (
                    <Button variant="outline" onClick={() => { window.location.href = `/api/contacts/uploaded/${jobId}/export`; }} disabled={!jobStatus || jobStatus.status !== 'completed'}>
                      Экспорт XLSX
                    </Button>
                  )}
                </div>
              )}

              {jobStatus && (
                <div className="text-sm text-muted-foreground">
                  Статус: {jobStatus.status} | Всего: {jobStatus.total} | Обработано: {jobStatus.processed} | Нашли телефоны: {jobStatus.foundPhones} | Нашли email: {jobStatus.foundEmails}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}


