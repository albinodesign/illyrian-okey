import Link from 'next/link';
import { LogoMark } from '../components/brand/Logo';

export const metadata = { title: 'Not found' };

export default function NotFound() {
  return (
    <main className="screen flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center">
      <LogoMark size={84} />
      <p className="eyebrow mt-6">Wrong turn</p>
      <h1 className="font-display mt-2 text-[36px] font-semibold leading-none text-[#f4ead9]">
        This table isn’t here
      </h1>
      <p className="mt-3 max-w-[300px] text-[13px] leading-relaxed text-[#a79c8e]">
        The page you were looking for does not exist. Head back to the lobby and start a fresh table.
      </p>
      <Link href="/" className="btn btn-primary mt-7 px-7">
        Return home
      </Link>
    </main>
  );
}
