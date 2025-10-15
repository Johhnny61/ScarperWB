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

  const handleViewConfig = (configId: string) => {
    // Find sessions for this config
    const configSessions = sessions.filter(session => session.configId === configId);
    if (configSessions.length > 0) {
      // Go to the latest session
      const latestSession = configSessions.sort((a, b) => 
        new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime()
      )[0];
      setLocation(`/?session=${latestSession.id}`);
    }
  };

  const handleExportConfig = async (configId: string) => {
    // Find sessions for this config and export the latest one
    const configSessions = sessions.filter(session => session.configId === configId);
    if (configSessions.length > 0) {
      const latestSession = configSessions.sort((a, b) => 
        new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime()
      )[0];
      
      try {
        const response = await fetch(`/api/sellers/${latestSession.id}/export`);
        if (!response.ok) throw new Error("Failed to export");

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sellers_${latestSession.id}.xlsx`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      } catch (error) {
        console.error("Export failed:", error);
      }
    }
  };

  const getConfigStatus = (configId: string) => {
    const configSessions = sessions.filter(session => session.configId === configId);
    if (configSessions.length === 0) return "idle";
    
    const latestSession = configSessions.sort((a, b) => 
      new Date(b.startedAt || 0).getTime() - new Date(a.startedAt || 0).getTime()
    )[0];
    
    return latestSession.status;
  };

  const getConfigStats = (configId: string) => {
    const configSessions = sessions.filter(session => session.configId === configId);
    if (configSessions.length === 0) return { totalSessions: 0, totalSellers: 0, qualifiedSellers: 0 };
    
    const totalSessions = configSessions.length;
    const totalSellers = configSessions.reduce((sum, session) => sum + (session.totalSellers || 0), 0);
    const qualifiedSellers = configSessions.reduce((sum, session) => sum + (session.qualifiedSellers || 0), 0);
    
    return { totalSessions, totalSellers, qualifiedSellers };
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "running":
        return <Loader2 className="h-4 w-4 animate-spin text-blue-500" />;
      case "completed":
        return <CheckCircle2 className="h-4 w-4 text-green-500" />;
      case "error":
        return <XCircle className="h-4 w-4 text-red-500" />;
      default:
        return <Clock className="h-4 w-4 text-gray-500" />;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "running":
        return <Badge variant="default" className="bg-blue-100 text-blue-800">Работает</Badge>;
      case "completed":
        return <Badge variant="default" className="bg-green-100 text-green-800">Завершен</Badge>;
      case "error":
        return <Badge variant="destructive">Ошибка</Badge>;
      default:
        return <Badge variant="secondary">Ожидание</Badge>;
    }
  };

  if (configsLoading || sessionsLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="container mx-auto px-4 py-8 max-w-7xl">
          <div className="flex items-center justify-center h-64">
            <Loader2 className="h-8 w-8 animate-spin" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">История настроек</h1>
          <p className="text-muted-foreground">
            Управление конфигурациями скрапинга и просмотр результатов
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="h-5 w-5" />
              Конфигурации скрапинга
            </CardTitle>
            <CardDescription>
              Список всех настроек скрапинга с возможностью просмотра результатов
            </CardDescription>
          </CardHeader>
          <CardContent>
            {configs.length === 0 ? (
              <div className="text-center py-8">
                <Settings className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                <p className="text-muted-foreground">Нет сохраненных конфигураций</p>
                <p className="text-sm text-muted-foreground mt-2">
                  Создайте первую конфигурацию на главной странице
                </p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>URL поиска</TableHead>
                    <TableHead>Страны</TableHead>
                    <TableHead>Мин. продаж/мес</TableHead>
                    <TableHead>Статус</TableHead>
                    <TableHead>Статистика</TableHead>
                    <TableHead>Создано</TableHead>
                    <TableHead>Действия</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {configs.map((config) => {
                    const status = getConfigStatus(config.id);
                    const stats = getConfigStats(config.id);
                    
                    return (
                      <TableRow key={config.id}>
                        <TableCell className="max-w-xs">
                          <div className="truncate" title={config.searchUrl}>
                            {config.searchUrl}
                          </div>
                        </TableCell>
                        <TableCell>{config.countries}</TableCell>
                        <TableCell>{config.minSalesPerMonth}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {getStatusIcon(status)}
                            {getStatusBadge(status)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-sm">
                            <div>Сессий: {stats.totalSessions}</div>
                            <div>Продавцов: {stats.totalSellers}</div>
                            <div>Квалифицировано: {stats.qualifiedSellers}</div>
                          </div>
                        </TableCell>
                        <TableCell>
                          {format(new Date(config.createdAt), "dd.MM.yyyy HH:mm")}
                        </TableCell>
                        <TableCell>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleViewConfig(config.id)}
                              disabled={stats.totalSessions === 0}
                            >
                              <Eye className="h-4 w-4 mr-1" />
                              Просмотр
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleExportConfig(config.id)}
                              disabled={stats.totalSessions === 0}
                            >
                              <Download className="h-4 w-4 mr-1" />
                              Экспорт
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
