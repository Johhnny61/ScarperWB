import { ThemeToggle } from "@/components/theme-toggle";
import { Database } from "lucide-react";

export function Header() {
  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4 flex h-16 items-center justify-between max-w-7xl">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center h-10 w-10 rounded-lg bg-primary text-primary-foreground">
            <Database className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold">WB Seller Scraper</h1>
            <p className="text-xs text-muted-foreground">Wildberries Data Collection</p>
          </div>
        </div>
        <ThemeToggle />
      </div>
    </header>
  );
}
