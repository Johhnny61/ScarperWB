import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Play, Square, Loader2 } from "lucide-react";

interface ControlPanelProps {
  status: "idle" | "running" | "completed" | "error";
  onStart: () => void;
  onStop: () => void;
  isLoading?: boolean;
}

const statusConfig = {
  idle: {
    label: "Готов",
    color: "bg-muted text-muted-foreground",
    icon: null,
  },
  running: {
    label: "Работает",
    color: "bg-primary text-primary-foreground",
    icon: <Loader2 className="h-3 w-3 animate-spin" />,
  },
  completed: {
    label: "Завершен",
    color: "bg-chart-2 text-white",
    icon: null,
  },
  error: {
    label: "Ошибка",
    color: "bg-destructive text-destructive-foreground",
    icon: null,
  },
};

export function ControlPanel({ status, onStart, onStop, isLoading }: ControlPanelProps) {
  const config = statusConfig[status];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <CardTitle className="text-xl font-semibold">Управление скрапингом</CardTitle>
            <CardDescription className="text-sm mt-1">
              Запуск и остановка процесса сбора данных
            </CardDescription>
          </div>
          <Badge className={`${config.color} flex items-center gap-1.5 px-3 py-1`} data-testid="badge-status">
            {config.icon}
            {config.label}
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="flex gap-3">
          <Button
            onClick={onStart}
            disabled={status === "running" || isLoading}
            className="flex-1"
            data-testid="button-start-scraping"
          >
            <Play className="mr-2 h-4 w-4" />
            Запустить скрапинг
          </Button>
          <Button
            onClick={onStop}
            disabled={status !== "running"}
            variant="destructive"
            className="flex-1"
            data-testid="button-stop-scraping"
          >
            <Square className="mr-2 h-4 w-4" />
            Остановить
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
