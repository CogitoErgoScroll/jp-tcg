// Test players. RandomController makes random *legal* choices (used to stress-test the rules engine).
// ScriptedController answers from a queue (used for rule scenarios). The real AI opponent comes later.
(function () {
  'use strict';
  const JP = window.JP;

  function defaultAnswer(req) {
    switch (req.kind) {
      case 'yesno': return false;
      case 'pick': return req.options.slice(0, req.min);
      case 'payment': return req.suggested;
      case 'mainAction': return req.options.find((o) => o.type === 'endMain');
      case 'attackResponse': return { type: 'pass' };
      case 'mulligan': return false;
      case 'goFirst': return true;
    }
  }
  JP.defaultAnswer = defaultAnswer;

  class RandomController {
    choose(g, pi, req) {
      const r = g.rand;
      switch (req.kind) {
        case 'yesno': return r() < 0.6;
        case 'pick': {
          const n = req.min + Math.floor(r() * (req.max - req.min + 1));
          return g.shuffle(req.options.slice()).slice(0, n);
        }
        case 'payment': return r() < 0.7 ? req.suggested : g.shuffle(req.options.slice()).slice(0, req.cost);
        case 'mainAction': {
          const real = req.options.filter((o) => o.type !== 'endMain');
          if (!real.length || r() < 0.12) return req.options.find((o) => o.type === 'endMain');
          return real[Math.floor(r() * real.length)];
        }
        case 'attackResponse': {
          const real = req.options.filter((o) => o.type !== 'pass');
          return real.length && r() < 0.5 ? real[Math.floor(r() * real.length)] : { type: 'pass' };
        }
        case 'mulligan': return r() < 0.2;
        case 'goFirst': return r() < 0.7;
      }
    }
  }
  JP.RandomController = RandomController;

  // answers: array consumed in order; each item is a value or a function(req, game) returning the answer.
  class ScriptedController {
    constructor(answers) { this.answers = answers || []; this.asked = []; }
    choose(g, pi, req) {
      this.asked.push(req);
      if (req.kind === 'payment') return req.suggested; // payments always use the suggested Areas in scenarios
      if (!this.answers.length) return defaultAnswer(req);
      const a = this.answers.shift();
      return typeof a === 'function' ? a(req, g) : a;
    }
  }
  JP.ScriptedController = ScriptedController;
})();
