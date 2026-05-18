const Papa = require('papaparse');
fetch("https://docs.google.com/spreadsheets/d/e/2PACX-1vTGjhKSKwnNuq5rl79bqsQGAP7hLIrKqThe9_K6n1KsFvpo7Gk5VKKyuDmHsR22HFzGv4dZtdsJ5XE9/pub?gid=1609185187&single=true&output=csv")
  .then(res => res.text())
  .then(text => {
      let lines = text.split('\n');
      console.log(lines[0]);
      console.log(lines[1]);
      console.log(lines[2]);
  });
