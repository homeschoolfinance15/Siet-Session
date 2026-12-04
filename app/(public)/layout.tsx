import Image from "next/image";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-start px-4 py-8 sm:justify-center">
      <div className="mb-6 flex flex-col items-center gap-2 text-center">
        <Image src="/logo.png" alt="Almond Tree New York" width={132} height={83} priority />
        <p className="text-sm font-medium text-muted-foreground">SEIT Session Notes</p>
      </div>
      <div className="w-full max-w-md">{children}</div>
    </main>
  );
}
