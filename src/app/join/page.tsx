import { Suspense } from 'react';
import { JoinForm } from '../../components/forms/JoinForm';

export const metadata = { title: 'Join a table' };

export default function JoinPage() {
  return (
    <Suspense fallback={<div className="screen" />}>
      <JoinForm />
    </Suspense>
  );
}
