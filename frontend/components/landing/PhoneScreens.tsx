/** The phone in the day story, front and back. A picture only: the steps beside it say the same in text. */
export function Phone() {
  return (
    <div className="phone-wrap" aria-hidden="true">
      <div className="phone"><div className="face back"><svg viewBox="0 0 36 36"><rect width="36" height="36" rx="10" fill="#157873" /><path d="M15 8.5a3 3 0 0 1 6 0V15h6.5a3 3 0 0 1 0 6H21v6.5a3 3 0 0 1-6 0V21h-2.6C9.4 21 7 18.6 7 15.6V15h8V8.5Z" fill="#fff" /><circle cx="27" cy="9" r="2.6" fill="#38bfa7" /></svg></div>
          <div className="face front"><div className="isle"></div><div className="screens">
            <div className="scr s-dose"><div className="hd"><span className="eg">Example</span><b>Today</b><small>3 doses to go</small></div><div className="push"><b>Time for a medicine</b><div><span>Taken</span><span>Skip</span></div></div><p><i className="ck go" />Morning tablet<em>8:00</em></p><p><i className="ck" />After lunch<em>2:00</em></p><p><i className="ck" />Night tablet<em>9:00</em></p><p className="warn">4 days of tablets left</p></div>
            <div className="scr s-check"><div className="hd"><span className="eg">Example</span><b>My medicines</b><small>Checked together</small></div><p><i className="mini" />Morning tablet</p><svg className="join" viewBox="0 0 20 40"><path d="M10 0v40" /></svg><p><i className="mini v" />Night tablet</p><div className="found"><b>Mentioned together</b>A source names both. Ask your doctor or pharmacist.<small>Source and date shown</small></div></div>
            <div className="scr s-lab"><div className="hd"><span className="eg">Example</span><b>HbA1c</b><small>Three reports, one line</small></div><svg className="chart" viewBox="0 0 200 150"><rect x="0" y="84" width="200" height="40" rx="6" /><path className="ln" d="M20 24 C60 30 70 62 100 62 S150 92 180 96" /><g><circle cx="20" cy="24" r="6" /><circle cx="100" cy="62" r="6" /><circle cx="180" cy="96" r="6" /></g></svg><p className="cap2">Shaded: the range on your report</p></div>
            <div className="scr s-link"><div className="hd"><span className="eg">Example</span><b>Share with a doctor</b><small>You choose what goes in</small></div><p><i className="ck on" />Medicines</p><p><i className="ck on" />Lab results</p><p><i className="ck on" />Allergies</p><p><i className="ck" />Conditions</p><div className="ready"><b>Link ready</b><span /><small>Ends after 3 days</small></div></div>
            <div className="scr s-done"><div className="hd big"><span className="eg">Example</span><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" /><circle className="ring" cx="50" cy="50" r="42" pathLength="1" /></svg><b>All done</b><small>3 of 3 taken</small></div><p><i className="ck on" />Morning tablet<em>8:05</em></p><p><i className="ck on" />After lunch<em>2:10</em></p><p><i className="ck on" />Night tablet<em>9:00</em></p></div>
            <div className="tabs"><i /><i /><i /><i /></div>
          </div></div>
      </div>
    </div>
  );
}
