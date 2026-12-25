import { VerifyEmail } from '@/components/VerifyEmail';
export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return <VerifyEmail token={(await searchParams).token ?? ''} />;
}
