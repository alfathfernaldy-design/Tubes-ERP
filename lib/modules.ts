export type Modul = "Sales & Distribution" | "Production" | "Procurement" | "Inventory";
export type Peran = "Staf" | "Kepala";

export type Me = {
  id_pengguna: string;
  email: string;
  nama: string;
  modul: Modul;
  peran: Peran;
  id_lokasi: string | null;
  nama_lokasi?: string | null;
};

export type PageDef = { slug: string; label: string; icon: string };
export type ModulDef = { modul: Modul; slug: string; short: string; icon: string; pages: PageDef[] };

export const MODULES: ModulDef[] = [
  {
    modul: "Sales & Distribution",
    slug: "sales-distribution",
    short: "S&D",
    icon: "store",
    pages: [
      { slug: "lokasi-akses", label: "Lokasi & Akses", icon: "map-pin" },
      { slug: "sales-order", label: "Sales Order", icon: "clipboard-list" },
      { slug: "ketersediaan-fg", label: "Ketersediaan FG", icon: "gem" },
      { slug: "alokasi-transfer-fg", label: "Alokasi & Transfer FG", icon: "truck" },
      { slug: "penjualan-piutang", label: "Penjualan & Piutang", icon: "scan-barcode" },
      { slug: "laporan-penjualan-stok", label: "Laporan Penjualan & Stok", icon: "chart" },
      { slug: "penelusuran-fg", label: "Penelusuran FG", icon: "search" },
    ],
  },
  {
    modul: "Production",
    slug: "production",
    short: "PPIC",
    icon: "factory",
    pages: [
      { slug: "template-bom-routing", label: "Template BOM & Routing", icon: "layers" },
      { slug: "data-kapasitas", label: "Data Kapasitas", icon: "gauge" },
      { slug: "permintaan-produksi", label: "Permintaan Produksi", icon: "inbox" },
      { slug: "sampel-bom", label: "Sampel & BOM", icon: "flask" },
      { slug: "mrp-ascp-timeline", label: "MRP/ASCP & Timeline", icon: "calendar" },
      { slug: "spk", label: "SPK", icon: "hammer" },
      { slug: "dashboard-spk-kapasitas", label: "Dashboard SPK & Kapasitas", icon: "chart" },
    ],
  },
  {
    modul: "Procurement",
    slug: "procurement",
    short: "PUR",
    icon: "shopping-cart",
    pages: [
      { slug: "vendor-harga-leadtime", label: "Vendor, Harga & Leadtime", icon: "building" },
      { slug: "material-request", label: "Material Request", icon: "inbox" },
      { slug: "purchase-requisition", label: "Purchase Requisition", icon: "file-text" },
      { slug: "rfq-purchase-order", label: "RFQ & Purchase Order", icon: "send" },
      { slug: "pemantauan-po-retur", label: "Pemantauan PO & Retur", icon: "radar" },
      { slug: "invoice-three-way-match", label: "Invoice & Three-way Match", icon: "receipt" },
      { slug: "kinerja-vendor", label: "Kinerja Vendor", icon: "chart" },
    ],
  },
  {
    modul: "Inventory",
    slug: "inventory",
    short: "INV",
    icon: "boxes",
    pages: [
      { slug: "master-item", label: "Master Item", icon: "tag" },
      { slug: "penerimaan-qc", label: "Penerimaan & QC", icon: "package-check" },
      { slug: "pengeluaran-bahan-spk", label: "Pengeluaran Bahan SPK", icon: "package-minus" },
      { slug: "penerimaan-hasil-produksi", label: "Penerimaan Hasil Produksi", icon: "package-plus" },
      { slug: "transfer-fg", label: "Transfer FG", icon: "truck" },
      { slug: "stock-opname", label: "Stock Opname", icon: "clipboard-check" },
      { slug: "laporan-stok-forecast", label: "Laporan Stok & Forecast", icon: "chart" },
    ],
  },
];

export const modulBySlug = (slug: string) => MODULES.find((m) => m.slug === slug);
export const modulDef = (modul: Modul) => MODULES.find((m) => m.modul === modul)!;
