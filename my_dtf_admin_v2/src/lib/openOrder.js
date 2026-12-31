// Une commande s'ouvre partout de la même façon : panneau flottant pour l'admin et le gérant, fiche de travail pour les ouvriers.
import { openSheet, isMgr } from './store.js';
import OrderPanel from '../views/OrderPanel.svelte';
import OrderSheet from '../views/OrderSheet.svelte';
export const openOrder = (id, props = {}) => (isMgr() ? openSheet(OrderPanel, { id, float: true, why: props.why || '', tab: props.tab || 'order' }) : openSheet(OrderSheet, { id, ...(props.work ? { work: true } : {}) }));
