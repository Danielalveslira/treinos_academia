import { Box, Button, Text } from '@primer/react'
import { ProductGrid } from './ProductGrid'
import { StorefrontHeader } from './StorefrontHeader'

export function ProductGroups({ groups, onZoom, onViewAllBrand }) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      {groups.map((group, index) => (
        <Box as="section" key={group.key} aria-label={`Produtos de ${group.brand}`}>
          <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
            <StorefrontHeader group={group} />
            <Text sx={{ fontSize: 0, color: 'fg.muted', whiteSpace: 'nowrap' }}>
              {group.count} produto{group.count === 1 ? '' : 's'}
            </Text>
          </Box>
          <Button as="a" href={`/vitrine/${group.key}`} sx={{ mb: 3 }}>
            Ver vitrine
          </Button>
          <ProductGrid
            items={group.items || []}
            onZoom={onZoom}
            hideBrand
            allowPriority={index === 0}
          />
          {group.count > (group.items?.length || 0) && (
            <Box sx={{ mt: 2 }}>
              <Button variant="invisible" onClick={() => onViewAllBrand(group.key)}>
                Ver todos os {group.count} produtos ↗
              </Button>
            </Box>
          )}
        </Box>
      ))}
    </Box>
  )
}
