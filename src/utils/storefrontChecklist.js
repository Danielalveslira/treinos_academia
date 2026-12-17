// Client-side mirror of set_storefront_editorial's STOREFRONT_INCOMPLETE checks (see
// supabase/migrations/20261223000015_storefront_structured_contacts.sql), so the owner sees
// exactly what is missing before submitting, instead of only after a generic rejected call.
// Keep these conditions in lockstep with that function -- the backend is still the real gate.
//
// Uses item.productCount/incompleteProductCount, two authorized aggregate COUNTs computed by
// private.storefront_json over every active product -- never the client-loaded `products`
// page (capped at 20, or fewer before "Mais produtos" is clicked), and never a second fetch
// of the whole catalog just to run this check.
function trimmedLength(value) {
  return (value || '').trim().length
}

export function storefrontSubmissionChecklist(item) {
  const activeCount = Number(item?.productCount ?? 0)
  const incompleteCount = Number(item?.incompleteProductCount ?? 0)
  return [
    { key: 'description', ok: trimmedLength(item?.description) >= 10, label: 'Descrição da vitrine com pelo menos 10 caracteres' },
    { key: 'hasProduct', ok: activeCount > 0, label: 'Pelo menos um produto ativo' },
    {
      key: 'productsComplete',
      ok: activeCount > 0 && incompleteCount === 0,
      label:
        activeCount > 0
          ? `Todos os produtos ativos completos (nome, marca, descrição, categoria, link e imagem)${incompleteCount ? ` — faltam ${incompleteCount}` : ''}`
          : 'Todos os produtos ativos completos (nome, marca, descrição, categoria, link e imagem)',
    },
  ]
}

export function storefrontReadyToSubmit(item) {
  return storefrontSubmissionChecklist(item).every((entry) => entry.ok)
}
