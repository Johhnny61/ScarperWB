import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Info, CheckCircle, AlertTriangle, XCircle } from "lucide-react";
import type { ScrapingLog } from "@shared/schema";
import { format } from "date-fns";

interface LogsPanelProps {
  logs: ScrapingLog[];
  isLoading?: boolean;
}

const levelConfig = {
  info: {
    icon: Info,
    color: "text-primary",
    bgColor: "bg-primary/10",
  },
  success: {
    icon: CheckCircle,
    color: "text-chart-2",
    bgColor: "bg-chart-2/10",
  },
  warning: {
    icon: AlertTriangle,
    color: "text-chart-3",
    bgColor: "bg-chart-3/10",
  },
  error: {
    icon: XCircle,
    color: "text-destructive",
    bgColor: "bg-destructive/10",
  },
};

export function LogsPanel({ logs, isLoading }: LogsPanelProps) {
  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-semibold">Логи процесса</CardTitle>
          <CardDescription className="text-sm">Загрузка логов...</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-64 flex items-center justify-center">
            <div className="text-sm text-muted-foreground">Загрузка...</div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl font-semibold">Логи процесса</CardTitle>
        <CardDescription className="text-sm">
          Отслеживание выполнения в реальном времени
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-64 w-full rounded-md border bg-black/30 p-4">
          {logs.length === 0 ? (
            <div className="flex items-center justify-center h-full text-muted-foreground text-sm">
              Логи появятся здесь при запуске скрапинга
            </div>
          ) : (
            <div className="space-y-2">
              {logs.map((log) => {
                const config = levelConfig[log.level as keyof typeof levelConfig] || levelConfig.info;
                const Icon = config.icon;

                return (
                  <div
                    key={log.id}
                    className={`flex items-start gap-2 p-2 rounded-md ${config.bgColor}`}
                    data-testid={`log-${log.id}`}
                  >
                    <Icon className={`h-4 w-4 mt-0.5 flex-shrink-0 ${config.color}`} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono text-muted-foreground">
                          {log.timestamp ? format(new Date(log.timestamp), "HH:mm:ss") : "—"}
                        </span>
                        <Badge variant="outline" className="text-xs">
                          {log.level}
                        </Badge>
                      </div>
                      <p className="text-sm mt-1 break-words" data-testid={`log-message-${log.id}`}>
                        {log.message}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
