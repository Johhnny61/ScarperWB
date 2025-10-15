import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Eye, Download, Clock, CheckCircle2, XCircle, Loader2, Settings } from "lucide-react";
import { format } from "date-fns";
import type { ScrapingConfig, ScrapingSession } from "@shared/schema";

export default function History() {
  const [, setLocation] = useLocation();

  const { data: configs = [], isLoading: configsLoading } = useQuery<ScrapingConfig[]>({
    queryKey: ["/api/configs"],
    refetchInterval: 5000,
  });

  const { data: sessions = [], isLoading: sessionsLoading } = useQuery<ScrapingSession[]>({
    queryKey: ["/api/sessions"],
    refetchInterval: 5000,
  });

  const handleViewSession = (sessionId: string) => {
    setLocation(`/?session=${sessionId}`);
  };

  const handleExportSession = async (sessionId: string) => {
    try {
      const response = await fetch(`/api/sellers/${sessionId}/export`);
      if (!response.ok) throw new Error("Failed to export");

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sellers_${sessionId}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error("Export failed:", error);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "completed":
        return (
          <Badge variant="default" className="bg-chart-2">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Завершено
          </Badge>
        );
      case "running":
        return (
          <Badge variant="default" className="bg-chart-1">
            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
            В процессе
          </Badge>
        );
      case "failed":
        return (
          <Badge variant="destructive">
            <XCircle className="h-3 w-3 mr-1" />
            Ошибка
          </Badge>
        );
      case "stopped":
        return (
          <Badge variant="secondary">
            <XCircle className="h-3 w-3 mr-1" />
            Остановлено
          </Badge>
        );
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const formatDate = (date: Date | string | null) => {
    if (!date) return "—";
    try {
      return format(new Date(date), "dd.MM.yyyy HH:mm");
    } catch {
      return "—";
    }
  };

  const calculateDuration = (start: Date | string | null, end: Date | string | null) => {
    if (!start) return "—";
    const startTime = new Date(start).getTime();
    const endTime = end ? new Date(end).getTime() : Date.now();
    const durationMs = endTime - startTime;
    const minutes = Math.floor(durationMs / 60000);
    const seconds = Math.floor((durationMs % 60000) / 1000);
    return `${minutes}м ${seconds}с`;
  };

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl font-bold">История запусков</CardTitle>
            <CardDescription>Загрузка...</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl font-bold">История запусков</CardTitle>
            <CardDescription>Все сессии скрапинга отображаются здесь</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 flex flex-col items-center justify-center text-center">
              <Clock className="h-12 w-12 text-muted-foreground mb-4" />
              <div className="text-muted-foreground">
                Нет истории запусков
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Запустите скрапинг на главной странице
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Calculate summary statistics
  const totalSessions = sessions.length;
  const completedSessions = sessions.filter(s => s.status === "completed").length;
  const totalSellersFound = sessions.reduce((sum, s) => sum + (s.totalSellers || 0), 0);
  const totalQualified = sessions.reduce((sum, s) => sum + (s.qualifiedSellers || 0), 0);

  return (
    <div className="container mx-auto px-4 py-8 max-w-7xl">
      <div className="space-y-6">
        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Всего запусков</CardDescription>
              <CardTitle className="text-3xl font-bold">{totalSessions}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Завершено</CardDescription>
              <CardTitle className="text-3xl font-bold">{completedSessions}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Найдено продавцов</CardDescription>
              <CardTitle className="text-3xl font-bold">{totalSellersFound}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-3">
              <CardDescription>Квалифицировано</CardDescription>
              <CardTitle className="text-3xl font-bold">{totalQualified}</CardTitle>
            </CardHeader>
          </Card>
        </div>

        {/* Sessions Table */}
        <Card>
          <CardHeader>
            <CardTitle className="text-2xl font-bold">История запусков</CardTitle>
            <CardDescription>Детальная информация о всех сессиях скрапинга</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="font-medium">Дата запуска</TableHead>
                    <TableHead className="font-medium">Статус</TableHead>
                    <TableHead className="font-medium">Длительность</TableHead>
                    <TableHead className="font-medium">Найдено</TableHead>
                    <TableHead className="font-medium">Обработано</TableHead>
                    <TableHead className="font-medium">Квалифицировано</TableHead>
                    <TableHead className="font-medium text-right">Действия</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sessions.map((session) => (
                    <TableRow key={session.id} data-testid={`row-session-${session.id}`}>
                      <TableCell className="font-medium">
                        {formatDate(session.startedAt)}
                      </TableCell>
                      <TableCell>{getStatusBadge(session.status)}</TableCell>
                      <TableCell>
                        {calculateDuration(session.startedAt, session.completedAt)}
                      </TableCell>
                      <TableCell>{session.totalSellers || 0}</TableCell>
                      <TableCell>{session.processedSellers || 0}</TableCell>
                      <TableCell>{session.qualifiedSellers || 0}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex gap-2 justify-end">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleViewSession(session.id)}
                            data-testid={`button-view-${session.id}`}
                          >
                            <Eye className="h-4 w-4 mr-1" />
                            Просмотр
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleExportSession(session.id)}
                            disabled={(session.totalSellers || 0) === 0}
                            data-testid={`button-export-${session.id}`}
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
