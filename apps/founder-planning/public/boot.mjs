/** Visible initialization failure rather than an indefinitely spinning page. */
try {
  await import('./app.mjs');
} catch (error) {
  console.error('Nabu vocabulary initialization failed:', error?.name, error?.message);
  const state=document.getElementById('loadingState');
  if(state){
    state.hidden=false;state.querySelector('.loader')?.remove();
    state.querySelector('strong').textContent='The vocabulary map could not start.';
    state.querySelector('span').textContent='Reload to retry. Your saved vocabulary has not been changed.';
  }
}
