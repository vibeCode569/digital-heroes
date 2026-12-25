import { ResetPasswordForm } from '@/components/ResetPasswordForm';
export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return <ResetPasswordForm token={(await searchParams).token ?? ''} />;
}
