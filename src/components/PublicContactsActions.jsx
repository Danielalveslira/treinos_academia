import { Box, Button } from '@primer/react'
import { LinkExternalIcon } from '@primer/octicons-react'

export const CONTACT_LABELS = {
  whatsapp: 'WhatsApp',
  instagram: 'Instagram',
  facebook: 'Facebook',
  website: 'Site',
  email: 'E-mail',
}

// Defense in depth: contacts already come from server-validated, normalized URLs (https
// only, mailto: for e-mail), but this is the component that turns them into real <a>
// targets, so it re-checks here too instead of trusting the payload blindly.
function isSafeHref(type, url) {
  if (type === 'email') return typeof url === 'string' && /^mailto:[^\s<>"']+$/.test(url)
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

// Shared rendering of structured public contacts: a WhatsApp primary action, if present,
// plus the remaining channels (Instagram, Facebook, website, e-mail) as compact secondary
// actions. Used by the public professional/establishment listing page, the storefront
// public page/catalog and every private preview that must show the same thing a visitor
// would see.
export function PublicContactsActions({ contacts, size = 'medium' }) {
  const safe = (contacts || []).filter((c) => isSafeHref(c.type, c.url))
  const whatsapp = safe.find((c) => c.type === 'whatsapp')
  const others = safe.filter((c) => c.type !== 'whatsapp')
  if (!safe.length) return null
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {whatsapp && (
        <Button
          as="a"
          href={whatsapp.url}
          target="_blank"
          rel="noopener noreferrer"
          variant="primary"
          size={size}
          block
          leadingVisual={LinkExternalIcon}
        >
          Falar no WhatsApp
        </Button>
      )}
      {others.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
          {others.map((contact) => (
            <Button
              key={contact.type}
              as="a"
              href={contact.url}
              {...(contact.type !== 'email' && { target: '_blank', rel: 'noopener noreferrer' })}
              size={size}
              leadingVisual={LinkExternalIcon}
            >
              {CONTACT_LABELS[contact.type]}
            </Button>
          ))}
        </Box>
      )}
    </Box>
  )
}
