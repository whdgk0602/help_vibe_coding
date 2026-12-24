/* 블로그·지도 페이지에 붙이는 예약 위젯
   <div id="clinic-widget"></div><script src="https://.../booking-widget.js"></script> */
(function () {
  var BASE = 'https://dongne-clinic-demo.supabase.co/rest/v1'
  var KEY = '{{SB_SECRET}}'

  function get(path) {
    return fetch(BASE + path, { headers: { apikey: KEY } }).then(function (r) { return r.json() })
  }

  get('/appointments?select=scheduled_at&status=eq.confirmed').then(function (rows) {
    var el = document.getElementById('clinic-widget')
    if (!el) return
    el.innerHTML = '<strong>확정된 예약 ' + rows.length + '건</strong> <a href="/book">예약하기</a>'
  })
})()
