import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SaleDetailClient } from "./sale-detail-client";
import type {
  Sale,
  SaleLine,
  SalePayment,
  Delivery,
  TransportFee,
  VoidRequest,
  Return,
  Refund,
  Product,
  SaleBalance,
} from "@/lib/supabase/types";

/** S-04: sale details, payments, delivery, and (Q12) void/return/refund. */
export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { data: auth } = await supabase.auth.getUser();
  const { data: profile } = auth.user
    ? await supabase.from("profiles").select("role").eq("id", auth.user.id).single()
    : { data: null };

  const [{ data: sale }, { data: lines }, { data: products }, { data: payments }, { data: balance }, { data: delivery }] =
    await Promise.all([
      supabase.from("sales").select("*").eq("id", id).single(),
      supabase.from("sale_lines").select("*").eq("sale_id", id),
      supabase.from("products").select("*"),
      supabase.from("sale_payments").select("*").eq("sale_id", id).order("paid_at"),
      supabase.from("sale_balances").select("*").eq("sale_id", id).maybeSingle(),
      supabase.from("deliveries").select("*").eq("sale_id", id).maybeSingle(),
    ]);

  if (!sale) notFound();

  const deliveryRow = delivery as Delivery | null;
  const { data: transportFee } = deliveryRow
    ? await supabase.from("transport_fees").select("*").eq("delivery_id", deliveryRow.id).maybeSingle()
    : { data: null };

  const { data: voidRequest } = await supabase
    .from("void_requests")
    .select("*")
    .eq("sale_id", id)
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const vr = voidRequest as VoidRequest | null;
  const [{ data: returns }, { data: refunds }] = vr
    ? await Promise.all([
        supabase.from("returns").select("*").eq("void_request_id", vr.id).order("recorded_at"),
        supabase.from("refunds").select("*").eq("void_request_id", vr.id).order("created_at"),
      ])
    : [{ data: [] }, { data: [] }];

  return (
    <SaleDetailClient
      sale={sale as Sale}
      balance={Number((balance as SaleBalance | null)?.balance ?? 0)}
      lines={(lines ?? []) as SaleLine[]}
      products={(products ?? []) as Product[]}
      payments={(payments ?? []) as SalePayment[]}
      delivery={deliveryRow}
      transportFee={(transportFee as TransportFee | null) ?? null}
      voidRequest={vr}
      returns={(returns ?? []) as Return[]}
      refunds={(refunds ?? []) as Refund[]}
      role={profile?.role}
      viewerId={auth.user?.id}
    />
  );
}
