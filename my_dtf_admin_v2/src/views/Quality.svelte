<script>
  // Page « الجودة » : évaluation des tirages et production partagée, séparée de l'écran des machines.
  import Icon from '../components/Icon.svelte';
  import QualityReview from '../components/QualityReview.svelte';
  import SharedProduction from '../components/SharedProduction.svelte';
</script>
<div class="nx admin-work">
  <header class="work-hero"><div class="nx-title"><span class="nx-icon"><Icon name="alert" size={27}/></span><div><span class="nx-kicker">MY DTF · QUALITY</span><h2>الجودة</h2><p>تقييم الطبعات الملغاة والاسترجاع، والإنتاج المشترك بين العمال</p></div></div></header>
  <QualityReview/>
  <SharedProduction/>
</div>
