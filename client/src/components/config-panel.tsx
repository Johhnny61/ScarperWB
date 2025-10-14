import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Save } from "lucide-react";

const configFormSchema = z.object({
  searchUrl: z.string().url({ message: "Введите корректный URL" }),
  countries: z.string().min(1, { message: "Укажите хотя бы одну страну" }),
  minSalesPerMonth: z.coerce.number().min(1, { message: "Минимум 1" }),
});

type ConfigFormValues = z.infer<typeof configFormSchema>;

interface ConfigPanelProps {
  onSave: (config: ConfigFormValues) => void;
  defaultValues?: Partial<ConfigFormValues>;
  isLoading?: boolean;
}

export function ConfigPanel({ onSave, defaultValues, isLoading }: ConfigPanelProps) {
  const form = useForm<ConfigFormValues>({
    resolver: zodResolver(configFormSchema),
    defaultValues: {
      searchUrl: defaultValues?.searchUrl || "https://www.wildberries.ru/catalog/0/search.aspx?search=%D0%BF%D0%BB%D0%B0%D1%82%D1%8C%D1%8F",
      countries: defaultValues?.countries || "Кыргызстан, Россия",
      minSalesPerMonth: defaultValues?.minSalesPerMonth || 500,
    },
  });

  function onSubmit(data: ConfigFormValues) {
    onSave(data);
  }

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle className="text-xl font-semibold">Настройки скрапинга</CardTitle>
        <CardDescription className="text-sm">
          Настройте параметры для автоматического сбора данных
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <FormField
              control={form.control}
              name="searchUrl"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">URL поиска</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="https://www.wildberries.ru/..."
                      {...field}
                      data-testid="input-search-url"
                      className="font-mono text-sm"
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    Страница Wildberries для поиска товаров
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="countries"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">Страны производства</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Кыргызстан, Россия"
                      {...field}
                      data-testid="input-countries"
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    Список стран через запятую для фильтрации
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="minSalesPerMonth"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-sm font-medium">Мин. продаж/месяц</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      placeholder="500"
                      {...field}
                      data-testid="input-min-sales"
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    Порог для отбора продавцов по эффективности
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button
              type="submit"
              className="w-full"
              disabled={isLoading}
              data-testid="button-save-config"
            >
              <Save className="mr-2 h-4 w-4" />
              Сохранить настройки
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
