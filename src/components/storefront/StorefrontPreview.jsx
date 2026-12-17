import { Box, Button, Heading, Spinner, Text } from '@primer/react'
import StorefrontImage from '../StorefrontImage'
import { PublicContactsActions } from '../PublicContactsActions'
import { formatCentavosBRL } from '../../utils/format'

// One visual model for "how this storefront will look in public", reused by the owner's
// own preview (StorefrontStatusCard.jsx) and the superadmin's review preview
// (AdminStorefrontView.jsx) instead of two divergent ad-hoc renderings. Takes the same
// draft shape `storefront_json()` already returns (name/description/contacts/products),
// never raw contacts JSON or centavos values.
//
// `products` is often only the first loaded page (storefront_json itself caps it at 20):
// `totalCount`/`onLoadMore` let this preview say so and fetch the rest, instead of silently
// passing off a partial list as "how this looks public" -- a storefront with more products
// than that would otherwise show a visibly incomplete preview with no indication why.
export function StorefrontPreview({ name, description, logoMediaId, contacts, products, totalCount, onLoadMore, loadingMore }) {
  const contactActions = Object.entries(contacts || {})
    .filter(([, url]) => url)
    .map(([type, url]) => ({ type, url }))
  return (
    <Box sx={{ overflowWrap: 'anywhere' }}>
      <Box sx={{ display: 'flex', gap: 3, alignItems: 'flex-start', mb: 3 }}>
        {logoMediaId ? (
          <StorefrontImage id={logoMediaId} alt={name} size={64} />
        ) : (
          <Box
            sx={{
              width: 64,
              height: 64,
              flexShrink: 0,
              borderRadius: 2,
              bg: 'canvas.subtle',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-hidden="true"
          >
            <Text sx={{ fontSize: 0, color: 'fg.muted' }}>sem logo</Text>
          </Box>
        )}
        <Box sx={{ minWidth: 0 }}>
          <Heading as="h3" sx={{ fontSize: 3, m: 0 }}>
            {name}
          </Heading>
          {description && <Text as="p">{description}</Text>}
        </Box>
      </Box>
      <Box sx={{ mb: 3 }}>
        <PublicContactsActions contacts={contactActions} />
        {contactActions.length === 0 && (
          <Text as="p" sx={{ fontSize: 0, color: 'fg.muted' }}>
            Nenhum contato público cadastrado ainda.
          </Text>
        )}
      </Box>
      <Text as="p" sx={{ fontSize: 0, color: 'attention.fg', fontWeight: 'bold', mb: 3 }}>
        Prévia privada — não publica nem contrata a vitrine.
      </Text>
      <Box
        sx={{
          display: 'grid',
          gap: 3,
          gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))',
        }}
      >
        {(products || []).map((product) => (
          <Box
            key={product.id}
            sx={{
              border: '1px solid',
              borderColor: 'border.default',
              borderRadius: 2,
              overflow: 'hidden',
            }}
          >
            <StorefrontImage id={product.mediaId} alt={product.name} />
            <Box sx={{ p: 2 }}>
              <Text as="p" sx={{ fontWeight: 'bold', fontSize: 1, m: 0 }}>
                {product.name || 'Produto em rascunho'}
              </Text>
              <Text as="p" sx={{ fontSize: 1 }}>
                {product.priceCentavos ? formatCentavosBRL(Number(product.priceCentavos)) : ''}
              </Text>
              {product.description && (
                <Text as="p" sx={{ fontSize: 0, color: 'fg.muted' }}>
                  {product.description}
                </Text>
              )}
            </Box>
          </Box>
        ))}
        {!products?.length && <Text as="p">Nenhum produto ainda.</Text>}
      </Box>
      {totalCount != null && (products?.length || 0) < totalCount && (
        <Box sx={{ mt: 3, textAlign: 'center' }}>
          <Text as="p" sx={{ fontSize: 0, color: 'fg.muted', mb: 2 }}>
            Mostrando {products.length} de {totalCount} produtos.
          </Text>
          <Button onClick={onLoadMore} disabled={loadingMore}>
            {loadingMore ? <Spinner size="small" /> : 'Carregar mais produtos'}
          </Button>
        </Box>
      )}
    </Box>
  )
}
