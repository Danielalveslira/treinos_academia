import { Box, Heading, Text } from '@primer/react'
import { PublicContactsActions } from '../../components/PublicContactsActions'
import { publicProductMediaUrl } from './publicProductCatalogService'

// One header for a storefront's public identity (logo, name, description, contacts),
// shared by the catalog list's per-brand section (ProductGroups.jsx) and the single-brand
// view (PublicProductsIsland.jsx) -- the same visual model the spec asks the public page,
// owner preview and admin preview to all share.
export function StorefrontHeader({ group, headingLevel = 'h2' }) {
  const contacts = Object.entries(group.contacts || {})
    .filter(([, url]) => url)
    .map(([type, url]) => ({ type, url }))
  const logoUrl = group.logoMediaId ? publicProductMediaUrl({ media_id: group.logoMediaId }) : null
  return (
    <Box sx={{ mb: 3 }}>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start', mb: 2 }}>
        {logoUrl ? (
          <Box
            as="img"
            src={logoUrl}
            alt=""
            width={56}
            height={56}
            loading="lazy"
            decoding="async"
            sx={{
              width: 56,
              height: 56,
              flexShrink: 0,
              borderRadius: 2,
              objectFit: 'contain',
              bg: 'canvas.subtle',
              border: '1px solid',
              borderColor: 'border.default',
            }}
          />
        ) : (
          <Box
            sx={{
              width: 56,
              height: 56,
              flexShrink: 0,
              borderRadius: 2,
              bg: 'canvas.subtle',
            }}
            aria-hidden="true"
          />
        )}
        <Box sx={{ minWidth: 0 }}>
          <Heading as={headingLevel} sx={{ fontSize: 2, m: 0 }}>
            {group.brand}
          </Heading>
          {group.description && <Text as="p">{group.description}</Text>}
        </Box>
      </Box>
      {contacts.length > 0 ? (
        <PublicContactsActions contacts={contacts} size="small" />
      ) : (
        group.contact && (
          <Text as="p" sx={{ fontSize: 0, color: 'fg.muted' }}>
            {group.contact}
          </Text>
        )
      )}
    </Box>
  )
}
