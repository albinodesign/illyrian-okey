import Link from 'next/link';
import { LogoMark } from '../../components/brand/Logo';

export const metadata = { title: 'Offline' };

export default function OfflinePage() {
  return (
    <main className="screen flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center">
      <LogoMark size={84} />
      <p className="eyebrow mt-6">Connection lost</p>
      <h1 className="font-display mt-2 text-[34px] font-semibold leading-none text-[#f4ead9]">
        You are offline
      </h1>
      <p className="mt-3 max-w-[300px] text-[13px] leading-relaxed text-[#a79c8e]">
        Your seat is safe. Reopen ILLYRIAN OKEY when your connection returns and the table will pick up where you left off.
      </p>
      <Link href="/" className="btn btn-secondary mt-7">
        Try again
      </Link>
    </main>
  );
}
