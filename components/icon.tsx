import {
  Store, Factory, ShoppingCart, Boxes, MapPin, ClipboardList, Gem, Truck, ScanBarcode, BarChart3, Search, Layers, Gauge,
  Inbox, FlaskConical, CalendarRange, Hammer, Building2, FileText, Send, Radar, Receipt, Tag, PackageCheck, PackageMinus,
  PackagePlus, ClipboardCheck, Bell, LayoutDashboard, LogOut, type LucideIcon,
} from "lucide-react";

const MAP: Record<string, LucideIcon> = {
  store: Store, factory: Factory, "shopping-cart": ShoppingCart, boxes: Boxes, "map-pin": MapPin,
  "clipboard-list": ClipboardList, gem: Gem, truck: Truck, "scan-barcode": ScanBarcode, chart: BarChart3, search: Search,
  layers: Layers, gauge: Gauge, inbox: Inbox, flask: FlaskConical, calendar: CalendarRange, hammer: Hammer,
  building: Building2, "file-text": FileText, send: Send, radar: Radar, receipt: Receipt, tag: Tag,
  "package-check": PackageCheck, "package-minus": PackageMinus, "package-plus": PackagePlus,
  "clipboard-check": ClipboardCheck, bell: Bell, dashboard: LayoutDashboard, logout: LogOut,
};

export function Icon({ name, className = "size-4" }: { name: string; className?: string }) {
  const C = MAP[name] ?? LayoutDashboard;
  return <C className={className} strokeWidth={1.75} aria-hidden />;
}
