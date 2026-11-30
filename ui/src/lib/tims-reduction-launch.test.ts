import { expect, it, vi } from 'vitest';
vi.mock('./platform', () => ({isDesktop:false}));
import { reductionLink, launchReduction } from './tims-reduction-launch';
const uuid = '11111111-1111-4111-8111-111111111111';
it('generates only the agreed links without server or sign-in information', () => {
  for(const app of ['filament','idtims'] as const) for(const kind of ['fraction','batch'] as const) expect(reductionLink(app,kind,uuid)).toBe(`${app}://${kind}/${uuid}`);
  expect(reductionLink('idtims','sample',uuid)).toBe(`idtims://sample/${uuid}`);
  expect(()=>reductionLink('filament','sample',uuid)).toThrow();
  for(const id of ['not-uuid',`${uuid}?token=synthetic`,`${uuid}#server`]) expect(()=>reductionLink('idtims','fraction',id)).toThrow();
});
it('explains that native apps require desktop UPb Lab in web delivery', async()=>{await expect(launchReduction('filament','fraction',uuid)).rejects.toThrow('desktop');});
