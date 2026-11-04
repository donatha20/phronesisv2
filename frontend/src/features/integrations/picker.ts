import { apiRequest } from '../../lib/api'

/* The Google Picker lets a member choose any file in their Drive; picking grants Phronesis drive.file access to
   that one file. It needs a browser API key and the Cloud project number, both safe to expose. */
const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY as string | undefined
const APP_ID = import.meta.env.VITE_GOOGLE_APP_ID as string | undefined

type PickedFile = { id: string; name: string }
// The Picker ships as an untyped global script.
type PickerGlobal = { picker: Record<string, any> }
declare global { interface Window { gapi?: { load: (name: string, callback: () => void) => void }; google?: PickerGlobal } }

export const pickerAvailable = () => Boolean(API_KEY && APP_ID)

let loading: Promise<void> | null = null
function loadPicker() {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://apis.google.com/js/api.js'
    script.async = true
    script.onload = () => window.gapi?.load('picker', () => resolve())
    script.onerror = () => { loading = null; reject(new Error('The Google Picker could not be loaded.')) }
    document.head.appendChild(script)
  })
  return loading
}

/** Opens the Picker and resolves with the chosen file, or null if the member closes it. */
export async function pickDriveFile(): Promise<PickedFile | null> {
  if (!pickerAvailable()) throw new Error('Choosing files from Google Drive is not set up on this server.')
  const [{ access_token }] = await Promise.all([apiRequest<{ access_token: string }>('/integrations/google/drive/picker-token/'), loadPicker()])
  const picker = window.google!.picker
  return new Promise((resolve) => {
    new picker.PickerBuilder()
      .addView(new picker.DocsView().setIncludeFolders(false).setSelectFolderEnabled(false))
      .setOAuthToken(access_token)
      .setDeveloperKey(API_KEY)
      .setAppId(APP_ID)
      .setCallback((data: { action: string; docs?: { id: string; name: string }[] }) => {
        if (data.action === picker.Action.PICKED && data.docs?.[0]) resolve({ id: data.docs[0].id, name: data.docs[0].name })
        else if (data.action === picker.Action.CANCEL) resolve(null)
      })
      .build()
      .setVisible(true)
  })
}
