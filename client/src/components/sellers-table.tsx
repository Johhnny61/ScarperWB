import { useState, useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CheckCircle2, XCircle, Download, Search } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { Seller } from "@shared/schema";

interface SellersTableProps {
  sellers: Seller[];
  isLoading?: boolean;
  sessionId?: string | null;
}

export function SellersTable({ sellers, isLoading, sessionId }: SellersTableProps) {
  const { toast } = useToast();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("qualified");

  // Filter and search logic
  const filteredSellers = useMemo(() => {
    let result = sellers;

    // Apply status filter
    if (statusFilter === "qualified") {
      result = result.filter(seller => seller.meetsThreshold);
    } else if (statusFilter === "not-qualified") {
      result = result.filter(seller => !seller.meetsThreshold);
    }

    // Apply search query
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(seller => 
        seller.wbName.toLowerCase().includes(query) ||
        seller.wbId.toLowerCase().includes(query) ||
        (seller.inn && seller.inn.toLowerCase().includes(query))
      );
    }

    return result;
  }, [sellers, statusFilter, searchQuery]);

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
              {filteredSellers.length !== sellers.length && ` (показано: ${filteredSellers.length})`}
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

        {/* Search and Filter Controls */}
        {sellers.length > 0 && (
          <div className="flex gap-3 mt-4 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Поиск по имени, WB ID или ИНН..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
                data-testid="input-search-sellers"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[200px]" data-testid="select-status-filter">
                <SelectValue placeholder="Фильтр по статусу" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Все продавцы</SelectItem>
                <SelectItem value="qualified">Прошли порог</SelectItem>
                <SelectItem value="not-qualified">Не прошли порог</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </CardHeader>
      <CardContent>
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="font-medium">Продавец</TableHead>
                <TableHead className="font-medium">WB ID</TableHead>
                <TableHead className="font-medium">Компания</TableHead>
                <TableHead className="font-medium">ИНН</TableHead>
                <TableHead className="font-medium">Продаж/мес</TableHead>
                <TableHead className="font-medium text-center">Статус</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredSellers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center">
                    <div className="text-muted-foreground text-sm">
                      Нет результатов по запросу
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                filteredSellers.map((seller) => (
                  <TableRow key={seller.id} data-testid={`row-seller-${seller.id}`}>
                    <TableCell className="font-medium" data-testid={`text-seller-name-${seller.id}`}>
                      {seller.wbName}
                    </TableCell>
                    <TableCell>
                      {seller.wbLink ? (
                        <a 
                          href={seller.wbLink} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded hover:bg-muted/80 transition-colors inline-block"
                          data-testid={`link-wb-${seller.id}`}
                        >
                          {seller.wbId}
                        </a>
                      ) : (
                        <code className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded" data-testid={`text-wb-id-${seller.id}`}>
                          {seller.wbId}
                        </code>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[200px]">
                      <div className="truncate" title={seller.firmName || seller.firmAddress || "—"}>
                        <div className="text-sm font-medium" data-testid={`text-firm-name-${seller.id}`}>
                          {seller.firmName || "—"}
                        </div>
                        {seller.firmAddress && (
                          <div className="text-xs text-muted-foreground truncate" data-testid={`text-firm-address-${seller.id}`}>
                            {seller.firmAddress}
                          </div>
                        )}
                      </div>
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
                    <TableCell data-testid={`text-sales-per-month-${seller.id}`}>
                      <span className="font-medium">
                        {seller.salesPerMonth?.toLocaleString() || "—"}
                      </span>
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
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
