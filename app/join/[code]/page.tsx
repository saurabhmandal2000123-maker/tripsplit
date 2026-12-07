import { JoinTripForm } from "@/components/trip/join-trip-form";

export default async function JoinWithCodePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <JoinTripForm initialCode={code} />;
}
