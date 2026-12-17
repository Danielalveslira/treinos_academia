export function safeExternalContact(contact) {
  if (!contact || !['whatsapp', 'instagram', 'facebook', 'website', 'email'].includes(contact.type))
    return null
  if (contact.type === 'email') {
    // mailto: nunca passa por new URL() com as mesmas regras de https -- validado à parte,
    // com o mesmo formato que normalizeEmail/mailtoHref (src/utils/publicContacts.js) produzem.
    if (!/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.url)) return null
    return { ...contact }
  }
  try {
    const url = new URL(contact.url)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    if (contact.type === 'whatsapp' && url.hostname !== 'wa.me') return null
    if (
      contact.type === 'instagram' &&
      !['instagram.com', 'www.instagram.com'].includes(url.hostname)
    )
      return null
    if (contact.type === 'facebook' && !['facebook.com', 'www.facebook.com'].includes(url.hostname))
      return null
    return { ...contact, url: url.href }
  } catch {
    return null
  }
}

export const EMPTY_LISTING_DRAFT = {
  displayName: '',
  categoryKey: '',
  modalityKeys: [],
  specialties: [],
  bio: '',
  city: '',
  uf: '',
  serviceMode: 'in_person',
  contacts: { whatsapp: '', instagram: '', facebook: '', website: '', email: '' },
  linkedCommunityId: '',
  useProfileAvatar: false,
}
