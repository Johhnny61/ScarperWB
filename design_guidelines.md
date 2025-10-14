# Design Guidelines: Wildberries Seller Scraper Dashboard

## Design Approach
**Selected Approach:** Design System-Based (Material Design principles)
**Justification:** This is a utility-focused, data-intensive application requiring efficiency, clarity, and professional appearance. Material Design provides excellent patterns for forms, tables, and status indicators essential for scraping automation tools.

**Core Design Principles:**
- Clarity over decoration: Information hierarchy drives all decisions
- Functional efficiency: Every element serves the workflow
- Professional aesthetics: Clean, technical appearance for developer/business users
- Real-time feedback: Clear status communication throughout scraping process

## Color Palette

**Dark Mode (Primary):**
- Background: 220 15% 12% (deep slate)
- Surface: 220 15% 16% (elevated slate)
- Surface variant: 220 15% 20% (card backgrounds)
- Primary: 210 100% 60% (vibrant blue for actions)
- Success: 142 76% 45% (green for completed scrapes)
- Warning: 38 92% 50% (amber for processing status)
- Error: 0 84% 60% (red for failures)
- Text primary: 210 20% 98%
- Text secondary: 210 15% 70%
- Border: 220 15% 25%

**Light Mode (Secondary):**
- Background: 0 0% 100%
- Surface: 210 20% 98%
- Surface variant: 210 30% 96%
- Primary: 210 100% 50%
- Text primary: 220 15% 12%
- Text secondary: 220 10% 40%
- Border: 220 15% 85%

## Typography

**Font Families:**
- Primary: 'Inter' from Google Fonts (UI, forms, tables)
- Monospace: 'JetBrains Mono' (API responses, IDs, technical data)

**Type Scale:**
- Display: text-3xl font-bold (Dashboard title)
- Heading: text-xl font-semibold (Section headers)
- Subheading: text-base font-medium (Card titles, table headers)
- Body: text-sm (Form labels, table data)
- Caption: text-xs (Helper text, timestamps)
- Code: text-sm font-mono (IDs, URLs)

## Layout System

**Spacing Primitives:** Use Tailwind units of 2, 4, 6, 8, 12, 16
- Tight spacing: p-2, gap-2 (within components)
- Standard spacing: p-4, gap-4 (between related elements)
- Section spacing: p-8, gap-8 (major sections)
- Page margins: p-12 or p-16 (outer containers)

**Grid Structure:**
- Container: max-w-7xl mx-auto px-4
- Two-column layout: 1/3 sidebar (config) + 2/3 main (results)
- Responsive: Stack to single column on mobile (< md breakpoint)

## Component Library

### Core Components

**Configuration Panel (Sidebar):**
- Card with surface variant background
- Rounded corners: rounded-lg
- Input fields: Dark background with subtle borders, focus:ring-2 ring-primary
- Labels: text-sm font-medium text-secondary
- Dropdowns: Custom styled with chevron icons
- Spacing: gap-6 between form sections

**Action Controls:**
- Primary button: bg-primary text-white hover:bg-primary/90, px-6 py-3, rounded-md
- Stop button: bg-error when active
- Status indicator: Colored dot (h-2 w-2 rounded-full) + text label
- Icons: Use Heroicons for consistency

**Data Table (Results):**
- Striped rows: even:bg-surface-variant/50
- Header: bg-surface-variant font-medium text-xs uppercase tracking-wider
- Cell padding: px-4 py-3
- Sticky header on scroll
- Column widths: wb_name (flex-1), wb_id (w-32), sales/month (w-32), INN (w-40)
- Row hover: hover:bg-surface-variant/30

**Status & Logging Panel:**
- Fixed height with scroll: h-64 overflow-y-auto
- Log entries: text-xs font-mono with timestamp
- Color-coded by type: info (blue), success (green), error (red), warning (amber)
- Background: bg-black/30 for terminal feel

**Progress Indicators:**
- Linear progress bar: h-1.5 bg-surface-variant with bg-primary fill
- Percentage text: text-sm font-medium
- Processing animation: Subtle pulse on active scraping card

### Navigation (Minimal)
- Top bar: h-16 bg-surface border-b border-border
- Logo/title: text-xl font-bold
- Settings icon (top-right): For future configuration access

### Data Display Patterns
- Metric cards: bg-surface-variant rounded-lg p-4
  - Large number: text-2xl font-bold
  - Label: text-xs text-secondary uppercase
- Empty state: Centered illustration placeholder + text-secondary message

### Forms & Inputs
- Text inputs: bg-surface border border-border rounded-md px-3 py-2
- Focus state: ring-2 ring-primary border-transparent
- Error state: border-error with text-error helper text below
- Multi-select (countries): Tag-style chips with remove icon

## Animations
**Minimal, purposeful only:**
- Button hover: transition-colors duration-150
- Loading spinner: animate-spin for scraping status
- Table row appearance: fade-in when new data arrives
- Status changes: subtle color transition duration-300
- No decorative animations

## Images
**No hero images** - This is a utility dashboard. Focus on functional clarity.
**Icons only:** Heroicons for UI elements (play, stop, settings, chevrons, check, x-circle)

## Accessibility
- All inputs with proper labels and aria-labels
- Keyboard navigation for all interactive elements
- High contrast ratios in both modes (WCAG AAA)
- Focus indicators: 2px ring with primary color
- Status communicated via text + color for colorblind users
- Table headers with scope attributes