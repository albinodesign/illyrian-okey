import type { Metadata } from 'next';
import { RoomClient } from '../../../components/room/RoomClient';

export const metadata: Metadata = {
  title: 'Private Table',
};

export default async function RoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  let decoded = code;
  try {
    decoded = decodeURIComponent(code);
  } catch {
    // keep raw segment
  }
  return <RoomClient code={decoded} />;
}
