import { t as _t } from './i18n.js';
// File format is independent of the order workflow (designer / print-ready).
export const RASTER_EXT=['png','jpg','jpeg','webp'];
export const READY_EXT=[...RASTER_EXT,'tif','tiff','psd','pdf','ai'];
export const READY_ACCEPT=READY_EXT.map(x=>'.'+x).join(',');
export const READY_MAX=2*1024**3;
export const RASTER_MAX=40*1024**2;
export const extOf=name=>/\.([^.]+)$/.exec(String(name))?.[1].toLowerCase()||'';
export const isRaster=name=>RASTER_EXT.includes(extOf(name));
export const usesRelay=(kind,file)=>kind==='ready'||!isRaster(file.name)||file.size>RASTER_MAX;
export function validateFile(file,kind){
 if(!READY_EXT.includes(extOf(file.name)))return _t('صيغة غير مدعومة: PNG · JPG · WEBP · PSD · TIFF · AI · PDF');
 if(!Number.isSafeInteger(file.size)||file.size<=0)return _t('ملف فارغ أو حجم غير معروف');
 if(file.size>READY_MAX)return _t('الحد الأقصى 2 جيغا للملف');
 return null;
}
export const hasDimensions=d=>Number.isFinite(d?.w)&&d.w>0&&Number.isFinite(d?.h)&&d.h>0;
export const safeRatio=d=>Array.isArray(d?.px)&&d.px.length===2&&d.px.every(v=>Number.isFinite(v)&&v>0)?d.px[1]/d.px[0]:hasDimensions(d)?d.h/d.w:null;
