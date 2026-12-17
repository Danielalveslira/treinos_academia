import { useState } from 'react'
import { Box, FormControl, Text, TextInput } from '@primer/react'
import { CONTACT_NORMALIZERS } from '../utils/publicContacts'

// Shared structured public-contacts editor: WhatsApp, Instagram, Facebook, website and
// e-mail, each optional and independently validated on blur. Used by professional/
// establishment listings (ProfessionalListingForm.jsx) and product storefronts
// (StorefrontDialog.jsx) so both reuse the same normalizer, labels and error messages.
export const CONTACT_FIELDS = [
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    placeholder: '(11) 91234-5678',
    caption: 'DDD + número, com ou sem +55. Vira um link wa.me.',
  },
  {
    key: 'instagram',
    label: 'Instagram',
    placeholder: '@seuusuario',
    caption: 'Usuário com ou sem @, ou o link do perfil.',
  },
  {
    key: 'facebook',
    label: 'Facebook',
    placeholder: 'facebook.com/suapagina',
    caption: 'Link da página ou perfil comercial.',
  },
  {
    key: 'website',
    label: 'Site',
    placeholder: 'https://seusite.com.br',
    caption: 'Link HTTPS do seu site.',
  },
  {
    key: 'email',
    label: 'E-mail comercial',
    placeholder: 'contato@seusite.com.br',
    caption: 'Endereço de e-mail para contato público.',
  },
]

export function ContactFieldsEditor({ value, onChange, disabled = false }) {
  // Erro só aparece depois que a pessoa sai do campo com algo digitado -- nunca para um
  // campo vazio (todos os canais são opcionais) nem antes da primeira interação.
  const [errors, setErrors] = useState({})
  const validateOnBlur = (key, rawValue) => {
    if (!rawValue.trim()) {
      setErrors((prev) => ({ ...prev, [key]: false }))
      return
    }
    setErrors((prev) => ({ ...prev, [key]: !CONTACT_NORMALIZERS[key](rawValue) }))
  }
  return (
    <Box sx={{ display: 'grid', gap: 3 }}>
      <Text sx={{ fontSize: 0, color: 'fg.muted' }}>
        Todos os canais são opcionais. Preenchidos, ficam públicos assim que a publicação for
        aprovada.
      </Text>
      {CONTACT_FIELDS.map(({ key, label, placeholder, caption }) => (
        <FormControl
          disabled={disabled}
          key={key}
          validationStatus={errors[key] ? 'error' : undefined}
        >
          <FormControl.Label>{label}</FormControl.Label>
          <TextInput
            block
            type={key === 'email' ? 'email' : 'text'}
            name={`contact-${key}`}
            autoComplete="off"
            placeholder={placeholder}
            value={value?.[key] || ''}
            onChange={(e) => {
              onChange({ ...value, [key]: e.target.value })
              if (errors[key]) setErrors((prev) => ({ ...prev, [key]: false }))
            }}
            onBlur={(e) => validateOnBlur(key, e.target.value)}
          />
          <FormControl.Caption>{caption}</FormControl.Caption>
          {errors[key] && (
            <FormControl.Validation variant="error">
              Não reconhecemos este {label.toLowerCase()}. Confira o formato.
            </FormControl.Validation>
          )}
        </FormControl>
      ))}
    </Box>
  )
}
