import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { ConfigPanel } from "@/components/config-panel";
import { ControlPanel } from "@/components/control-panel";
import { SellersTable } from "@/components/sellers-table";
import { LogsPanel } from "@/components/logs-panel";
import { StatsCards } from "@/components/stats-cards";
import { useToast } from "@/hooks/use-toast";
import { queryClient, apiRequest } from "@/lib/queryClient";
import type { ScrapingConfig, ScrapingSession, Seller, ScrapingLog } from "@shared/schema";

export default function Dashboard() {
  const { toast } = useToast();
  const [location, navigate] = useLocation();
  
  // Get session ID directly from URL
  const searchParams = new URLSearchParams(location.split('?')[1] || '');
  const currentSessionId = searchParams.get('session');
  
  console.log('[Dashboard] location:', location, 'sessionId:', currentSessionId);

  // Fetch configuration
  const { data: config } = useQuery<ScrapingConfig>({
    queryKey: ["/api/config"],
  });

  // Fetch current session - queryKey changes trigger automatic refetch
  const { data: session, isLoading: sessionLoading } = useQuery<ScrapingSession | null>({
    queryKey: ["/api/session", currentSessionId || "none"],
    queryFn: currentSessionId 
      ? undefined // Use default queryFn
      : async () => null, // Return null if no session
    refetchInterval: (query) => {
      const data = query.state.data;
      return data?.status === "running" ? 2000 : false;
    },
  });
  
  console.log('[Dashboard] session data:', session, 'loading:', sessionLoading);

  // Fetch sellers - queryKey changes trigger automatic refetch
  const { data: sellers = [], isLoading: sellersLoading } = useQuery<Seller[]>({
    queryKey: ["/api/sellers", currentSessionId || "none"],
    queryFn: currentSessionId
      ? undefined // Use default queryFn
      : async () => [], // Return empty array if no session
    refetchInterval: (query) => {
      return session?.status === "running" ? 3000 : false;
    },
  });

  // Fetch logs - queryKey changes trigger automatic refetch
  const { data: logs = [], isLoading: logsLoading } = useQuery<ScrapingLog[]>({
    queryKey: ["/api/logs", currentSessionId || "none"],
    queryFn: currentSessionId
      ? undefined // Use default queryFn
      : async () => [], // Return empty array if no session
    refetchInterval: (query) => {
      return session?.status === "running" ? 2000 : false;
    },
  });

  // WebSocket connection for real-time updates
  useEffect(() => {
    if (!currentSessionId) return;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const socket = new WebSocket(wsUrl);

    socket.onopen = () => {
      console.log("WebSocket connected");
      socket.send(JSON.stringify({ type: "subscribe", sessionId: currentSessionId }));
    };

    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      
      if (data.type === "log") {
        queryClient.invalidateQueries({ queryKey: ["/api/logs", currentSessionId] });
      } else if (data.type === "session_update") {
        queryClient.invalidateQueries({ queryKey: ["/api/session", currentSessionId] });
      } else if (data.type === "seller_update") {
        queryClient.invalidateQueries({ queryKey: ["/api/sellers", currentSessionId] });
      } else if (data.type === "completion" && data.sessionId === currentSessionId) {
        // Show completion notification with summary
        const { summary } = data;
        const totalSellers = summary?.totalSellers ?? 0;
        const processedSellers = summary?.processedSellers ?? 0;
        const qualifiedSellers = summary?.qualifiedSellers ?? 0;
        
        toast({
          title: "Скрапинг завершен!",
          description: `Найдено: ${totalSellers} продавцов | Обработано: ${processedSellers} | Квалифицировано: ${qualifiedSellers}`,
          duration: 10000,
        });
      }
    };

    socket.onerror = (error) => {
      console.error("WebSocket error:", error);
    };

    return () => {
      socket.close();
    };
  }, [currentSessionId]);

  // Save configuration mutation
  const saveConfigMutation = useMutation({
    mutationFn: async (values: { searchUrl: string; countries: string; minSalesPerMonth: number }) => {
      return await apiRequest("POST", "/api/config", values);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/config"] });
      toast({
        title: "Настройки сохранены",
        description: "Конфигурация успешно обновлена",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка",
        description: error.message || "Не удалось сохранить настройки",
        variant: "destructive",
      });
    },
  });

  // Start scraping mutation
  const startScrapingMutation = useMutation({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/scraping/start", {});
      const data = await response.json();
      return data as { sessionId: string };
    },
    onSuccess: (data) => {
      // Navigate to dashboard with session parameter (location change triggers refetch)
      navigate(`/?session=${data.sessionId}`);
      toast({
        title: "Скрапинг запущен",
        description: "Процесс сбора данных начался",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка запуска",
        description: error.message || "Не удалось запустить скрапинг",
        variant: "destructive",
      });
    },
  });

  // Stop scraping mutation
  const stopScrapingMutation = useMutation({
    mutationFn: async () => {
      return await apiRequest("POST", "/api/scraping/stop", {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/session"] });
      toast({
        title: "Скрапинг остановлен",
        description: "Процесс сбора данных прерван",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Ошибка остановки",
        description: error.message || "Не удалось остановить скрапинг",
        variant: "destructive",
      });
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left column: Configuration */}
          <div className="lg:col-span-1 space-y-6">
            <ConfigPanel
              onSave={(values) => saveConfigMutation.mutate(values)}
              defaultValues={config ? {
                searchUrl: config.searchUrl,
                countries: config.countries,
                minSalesPerMonth: config.minSalesPerMonth,
                schedulerEnabled: config.schedulerEnabled ?? false,
                scheduleIntervalHours: config.scheduleIntervalHours ?? 24,
              } : undefined}
              isLoading={saveConfigMutation.isPending}
            />
          </div>

          {/* Right column: Main content */}
          <div className="lg:col-span-2 space-y-6">
            <ControlPanel
              status={(session?.status as "idle" | "running" | "error" | "completed") || "idle"}
              onStart={() => startScrapingMutation.mutate()}
              onStop={() => stopScrapingMutation.mutate()}
              isLoading={startScrapingMutation.isPending || stopScrapingMutation.isPending}
            />

            <StatsCards session={session || null} isLoading={sessionLoading} />

            <SellersTable sellers={sellers} isLoading={sellersLoading} sessionId={currentSessionId} />

            <LogsPanel logs={logs} isLoading={logsLoading} />
          </div>
        </div>
      </div>
    </div>
  );
}
