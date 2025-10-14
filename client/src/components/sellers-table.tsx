import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckCircle2, XCircle, Download } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { Seller } from "@shared/schema";

interface SellersTableProps {
  sellers: Seller[];
  isLoading?: boolean;
  sessionId?: string | null;
}

export function SellersTable({ sellers, isLoading, sessionId }: SellersTableProps) {
  const { toast } = useToast();

  const handleExport = async () => {
    if (!sessionId) {
      toast({
        title: "Ошибка",
        description: "Нет активной сессии для экспорта",
        variant: "destructive",
      });
      return;
    }

    try {
      const response = await fetch(`/api/sellers/${sessionId}/export`);
      
      if (!response.ok) {
        throw new Error("Не удалось экспортировать данные");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sellers_${sessionId}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      toast({
        title: "Экспорт завершен",
        description: "Файл CSV успешно загружен",
      });
    } catch (error: any) {
      toast({
        title: "Ошибка экспорта",
        description: error.message || "Не удалось экспортировать данные",
        variant: "destructive",
      });
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-semibold">Результаты сбора</CardTitle>
          <CardDescription className="text-sm">Загрузка данных...</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-64 flex items-center justify-center">
            <div className="text-sm text-muted-foreground">Загрузка...</div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (sellers.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-semibold">Результаты сбора</CardTitle>
          <CardDescription className="text-sm">
            Данные о продавцах появятся здесь после запуска скрапинга
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="h-64 flex flex-col items-center justify-center text-center">
            <div className="text-muted-foreground text-sm">
              Нет данных для отображения
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              Настройте параметры и запустите скрапинг
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <CardTitle className="text-xl font-semibold">Результаты сбора</CardTitle>
            <CardDescription className="text-sm">
              Найдено продавцов: {sellers.length}
            </CardDescription>
          </div>
          {sellers.length > 0 && (
            <Button 
              onClick={handleExport}
              variant="outline"
              size="sm"
              data-testid="button-export-csv"
            >
              <Download className="mr-2 h-4 w-4" />
              Экспорт CSV
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="font-medium">Продавец</TableHead>
                <TableHead className="font-medium">WB ID</TableHead>
                <TableHead className="font-medium">Продаж</TableHead>
                <TableHead className="font-medium">Месяцев</TableHead>
                <TableHead className="font-medium">Продаж/мес</TableHead>
                <TableHead className="font-medium">ИНН</TableHead>
                <TableHead className="font-medium text-center">Статус</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sellers.map((seller) => (
                <TableRow key={seller.id} data-testid={`row-seller-${seller.id}`}>
                  <TableCell className="font-medium" data-testid={`text-seller-name-${seller.id}`}>
                    {seller.wbName}
                  </TableCell>
                  <TableCell>
                    <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded" data-testid={`text-wb-id-${seller.id}`}>
                      {seller.wbId}
                    </code>
                  </TableCell>
                  <TableCell data-testid={`text-total-sales-${seller.id}`}>
                    {seller.totalSales?.toLocaleString() || "—"}
                  </TableCell>
                  <TableCell data-testid={`text-months-${seller.id}`}>
                    {seller.monthsOnPlatform || "—"}
                  </TableCell>
                  <TableCell data-testid={`text-sales-per-month-${seller.id}`}>
                    {seller.salesPerMonth?.toLocaleString() || "—"}
                  </TableCell>
                  <TableCell>
                    {seller.inn ? (
                      <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded" data-testid={`text-inn-${seller.id}`}>
                        {seller.inn}
                      </code>
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-center">
                    {seller.meetsThreshold ? (
                      <Badge variant="default" className="bg-chart-2 hover:bg-chart-2/90" data-testid={`badge-qualified-${seller.id}`}>
                        <CheckCircle2 className="h-3 w-3 mr-1" />
                        Прошел
                      </Badge>
                    ) : (
                      <Badge variant="secondary" data-testid={`badge-not-qualified-${seller.id}`}>
                        <XCircle className="h-3 w-3 mr-1" />
                        Не прошел
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
