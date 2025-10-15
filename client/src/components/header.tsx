import { Link, useLocation } from "wouter";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Database, LayoutDashboard, History } from "lucide-react";

export function Header() {
  const [location] = useLocation();

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4 flex h-16 items-center justify-between max-w-7xl">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="flex items-center justify-center h-10 w-10 rounded-lg bg-primary text-primary-foreground">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold">WB Seller Scraper</h1>
              <p className="text-xs text-muted-foreground">Wildberries Data Collection</p>
            </div>
          </div>

          <nav className="flex gap-2">
            <Link href="/">
              <Button
                variant={location === "/" ? "default" : "ghost"}
                size="sm"
                data-testid="link-dashboard"
              >
                <LayoutDashboard className="h-4 w-4 mr-2" />
                Панель
              </Button>
            </Link>
            <Link href="/history">
              <Button
                variant={location === "/history" ? "default" : "ghost"}
                size="sm"
                data-testid="link-history"
              >
                <History className="h-4 w-4 mr-2" />
                История
              </Button>
            </Link>
            <Link href="/contacts">
              <Button
                variant={location === "/contacts" ? "default" : "ghost"}
                size="sm"
                data-testid="link-contacts"
              >
                Поиск контактов
              </Button>
            </Link>
          </nav>
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}
