import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckCircle2, XCircle } from "lucide-react";
import type { Seller } from "@shared/schema";

interface SellersTableProps {
  sellers: Seller[];
  isLoading?: boolean;
}

export function SellersTable({ sellers, isLoading }: SellersTableProps) {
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
        <CardTitle className="text-xl font-semibold">Результаты сбора</CardTitle>
        <CardDescription className="text-sm">
          Найдено продавцов: {sellers.length}
        </CardDescription>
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
