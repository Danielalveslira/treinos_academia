// Client-side mirror of set_storefront_editorial's STOREFRONT_INCOMPLETE checks (see
// supabase/migrations/20261223000015_storefront_structured_contacts.sql), so the owner sees
// exactly what is missing before submitting, instead of only after a generic rejected call.
// Keep these conditions in lockstep with that function -- the backend is still the real gate.
function trimmedLength(value) {
  return (value || '').trim().length
}

export function activeStorefrontProducts(products) {
  return (products || []).filter((p) => !p.archived)
}

export function storefrontSubmissionChecklist(item, products) {
  const active = activeStorefrontProducts(products)
  const checklist = [
    { key: 'description', ok: trimmedLength(item?.description) >= 10, label: 'Descrição da vitrine com pelo menos 10 caracteres' },
    { key: 'hasProduct', ok: active.length > 0, label: 'Pelo menos um produto ativo' },
  ]
  const incompleteProducts = active.filter(
    (p) =>
      trimmedLength(p.name) < 2 ||
      trimmedLength(p.brand) < 2 ||
      trimmedLength(p.description) < 10 ||
      trimmedLength(p.category) < 2 ||
      !p.storeUrl ||
      !p.mediaId
  )
  checklist.push({
    key: 'productsComplete',
    ok: active.length > 0 && incompleteProducts.length === 0,
    label:
      active.length > 0
        ? `Todos os produtos ativos completos (nome, marca, descrição, categoria, link e imagem)${incompleteProducts.length ? ` — faltam ${incompleteProducts.length}` : ''}`
        : 'Todos os produtos ativos completos (nome, marca, descrição, categoria, link e imagem)',
  })
  return checklist
}

export function storefrontReadyToSubmit(item, products) {
  return storefrontSubmissionChecklist(item, products).every((entry) => entry.ok)
}
