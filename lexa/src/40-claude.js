/* The supplied Claude-host adapter is preserved in lexa/recovered/src/40-claude.js.
   The connected build sends only explicit, bounded jobs to the Nabu backend.
   Implementations are installed by 80-nabu.js before startup. */
var trBusy=false,trErr="";
function askJson(){throw Error("Direct provider calls are unavailable.");}
function explain(){throw Error("Choose Generate in the reader.");}
function askSubj(){}
function askChat(){}
function prepareLt(){}
