// Escrito para funcionar em qualquer versao do Node: serve justamente para detectar as antigas.
var minimum = [22, 13];
var current = process.versions.node.split('.').map(Number);
if (current[0] < minimum[0] || (current[0] === minimum[0] && current[1] < minimum[1])) {
  console.log('');
  console.log('  O Node.js instalado \u00e9 o ' + process.versions.node + ', mas o Veludo Poker precisa do ' + minimum.join('.') + ' ou mais novo.');
  console.log('  Baixe a vers\u00e3o LTS em https://nodejs.org, instale por cima e tente de novo.');
  console.log('');
  process.exit(1);
}
