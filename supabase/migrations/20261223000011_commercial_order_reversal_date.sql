set local lock_timeout='5s';
set local statement_timeout='30s';
-- Projeção aditiva para o histórico do pagante; o valor devolvido é integral no
-- motor existente (commercial_orders.status='reversed' só após crédito no ledger).
create or replace function private.commercial_order_json(o public.commercial_orders) returns jsonb
language sql stable set search_path = '' as $$
select jsonb_build_object('id',o.id,'resourceId',o.resource_id,'offeringCode',o.offering_code,'priceVersionId',o.price_version_id,
 'contentRevision',o.content_revision::text,'durationDays',o.duration_days::text,'unitPriceCash',o.unit_price_cash::text,'totalCash',o.total_cash::text,
 'status',o.status,'createdAt',o.created_at,'quoteExpiresAt',o.quote_expires_at,'fulfilledAt',o.fulfilled_at,'periodStart',o.period_start,'periodEnd',o.period_end,
 'reversedAt',(select max(e.occurred_at) from public.commercial_order_events e where e.order_id=o.id and e.action='reversed'),
 'refundPolicy',(select policy_snapshot from private.refund_quote_terms where order_id=o.id),
 'terms',(select private.commercial_terms_json(t) from private.commercial_quote_terms t where t.order_id=o.id))
$$;
