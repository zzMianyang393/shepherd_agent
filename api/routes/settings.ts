import { Router, type Request, type Response } from 'express'
import { encryptString } from '../secure.js'
import { getPublicModelSettings, setInternalModelSettings } from '../settings.js'

const router = Router()

router.get('/model', async (req: Request, res: Response) => {
  const settings = await getPublicModelSettings()
  res.json({ success: true, data: settings })
})

router.put('/model', async (req: Request, res: Response) => {
  const { baseUrl, model, apiKey, budgetDaily } = req.body || {}

  const next: any = {}
  if (typeof baseUrl === 'string' && baseUrl.trim()) next.baseUrl = baseUrl.trim()
  if (typeof model === 'string' && model.trim()) next.model = model.trim()
  if (typeof budgetDaily === 'number') next.budgetDaily = budgetDaily

  if (typeof apiKey === 'string') {
    try {
      next.apiKeyEncrypted = apiKey.trim() ? encryptString(apiKey.trim()) : undefined
    } catch (e) {
      res.status(400).json({ success: false, error: (e as Error).message })
      return
    }
  }

  await setInternalModelSettings(next)
  const settings = await getPublicModelSettings()
  res.json({ success: true, data: settings })
})

export default router

