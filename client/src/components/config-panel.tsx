import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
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
import { Save, Clock } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";

const configFormSchema = z.object({
  searchUrl: z.string().min(1, { message: "Введите запрос (Что ищем?)" }),
  countries: z.string().min(1, { message: "Укажите хотя бы одну страну" }),
  minSalesPerMonth: z.coerce.number().min(1, { message: "Минимум 1" }),
  schedulerEnabled: z.boolean().optional(),
  scheduleIntervalHours: z.coerce.number().min(1, { message: "Минимум 1 час" }).optional(),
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
      searchUrl: defaultValues?.searchUrl || "платья",
      countries: defaultValues?.countries || "Кыргызстан, Россия",
      minSalesPerMonth: defaultValues?.minSalesPerMonth || 500,
      schedulerEnabled: defaultValues?.schedulerEnabled || false,
      scheduleIntervalHours: defaultValues?.scheduleIntervalHours || 24,
    },
  });

  const COUNTRY_OPTIONS = [
    "Кыргызстан",
    "Россия",
    "Албания",
    "Армения",
    "Бангладеш",
    "Беларусь",
    "Бельгия",
    "Бенин",
  ];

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
                  <FormLabel className="text-sm font-medium">Что ищем?</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Например: платья"
                      {...field}
                      data-testid="input-search-url"
                      className="font-mono text-sm"
                    />
                  </FormControl>
                  <FormDescription className="text-xs">
                    Текст запроса для поиска продавцов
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
                  <FormLabel className="text-sm font-medium">Страны</FormLabel>
                  <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                    {COUNTRY_OPTIONS.map((name) => {
                      const selected = (field.value || "")
                        .split(",")
                        .map((s) => s.trim().toLowerCase())
                        .filter(Boolean)
                        .includes(name.toLowerCase());
                      return (
                        <label key={name} className="flex items-center gap-2 text-sm cursor-pointer select-none">
                          <Checkbox
                            checked={selected}
                            onCheckedChange={(val) => {
                              const current = (field.value || "")
                                .split(",")
                                .map((s) => s.trim())
                                .filter(Boolean);
                              let next: string[];
                              if (val) {
                                next = Array.from(new Set([...current, name]));
                              } else {
                                next = current.filter((n) => n.toLowerCase() !== name.toLowerCase());
                              }
                              field.onChange(next.join(", "));
                            }}
                          />
                          <span>{name}</span>
                        </label>
                      );
                    })}
                  </div>
                  <FormDescription className="text-xs">
                    Отметьте нужные страны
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

            <Separator />

            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <h3 className="text-sm font-semibold">Автоматический запуск</h3>
              </div>

              <FormField
                control={form.control}
                name="schedulerEnabled"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3">
                    <div className="space-y-0.5">
                      <FormLabel className="text-sm font-medium">
                        Планировщик
                      </FormLabel>
                      <FormDescription className="text-xs">
                        Автоматический запуск по расписанию
                      </FormDescription>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        data-testid="switch-scheduler-enabled"
                      />
                    </FormControl>
                  </FormItem>
                )}
              />

              {form.watch("schedulerEnabled") && (
                <FormField
                  control={form.control}
                  name="scheduleIntervalHours"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm font-medium">Интервал (часы)</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          placeholder="24"
                          {...field}
                          data-testid="input-schedule-interval"
                        />
                      </FormControl>
                      <FormDescription className="text-xs">
                        Запускать каждые N часов
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
            </div>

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
