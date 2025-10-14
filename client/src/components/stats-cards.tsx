import { Card, CardContent } from "@/components/ui/card";
import { Users, CheckCircle, TrendingUp, Clock } from "lucide-react";
import type { ScrapingSession } from "@shared/schema";

interface StatsCardsProps {
  session: ScrapingSession | null;
  isLoading?: boolean;
}

export function StatsCards({ session, isLoading }: StatsCardsProps) {
  const stats = [
    {
      title: "Всего продавцов",
      value: session?.totalSellers || 0,
      icon: Users,
      color: "text-primary",
    },
    {
      title: "Обработано",
      value: session?.processedSellers || 0,
      icon: Clock,
      color: "text-chart-3",
    },
    {
      title: "Квалифицированных",
      value: session?.qualifiedSellers || 0,
      icon: CheckCircle,
      color: "text-chart-2",
    },
    {
      title: "Процент успеха",
      value: session?.totalSellers
        ? `${Math.round((session.qualifiedSellers || 0) / session.totalSellers * 100)}%`
        : "0%",
      icon: TrendingUp,
      color: "text-chart-4",
    },
  ];

  if (isLoading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <Card key={i}>
            <CardContent className="p-6">
              <div className="h-16 animate-pulse bg-muted rounded" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {stats.map((stat, index) => {
        const Icon = stat.icon;
        return (
          <Card key={index}>
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                    {stat.title}
                  </p>
                  <p className="text-2xl font-bold mt-2" data-testid={`stat-${stat.title.toLowerCase().replace(/\s+/g, '-')}`}>
                    {stat.value}
                  </p>
                </div>
                <div className={`p-3 rounded-lg bg-muted ${stat.color}`}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
