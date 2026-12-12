export function generateStaticParams() {
  return [
    { centerId: 'src_farouk' },
    { centerId: 'src_manara' },
    { centerId: 'src_roya' },
    { centerId: 'src_4geeks' },
  ];
}

export default function CenterLayout({ children }: { children: React.ReactNode }) {
  return children;
}
