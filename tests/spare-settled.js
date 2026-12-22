// The spare-tire lookup starts when the tire section opens, and its reply redraws whatever tire page is open. A test that
// measures or touches that page first waits for the reply, or the element it holds can be replaced under it
// (0.0.659 CI: styled-tire-flow and trailer-editor, boundingBox() null).
module.exports=p=>p.waitForFunction(()=>{const s=Garage.car().tires.spare,L=s&&s.lookup;return !!L&&'failed' in L;},null,{timeout:15000});
