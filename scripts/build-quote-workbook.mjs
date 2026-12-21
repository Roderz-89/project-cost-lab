import fs from "node:fs/promises";
import {Workbook,SpreadsheetFile} from "@oai/artifact-tool";
const wb=Workbook.create({defaultFont:"Helvetica Neue"});
const example=wb.worksheets.add("Example");
const blank=wb.worksheets.add("Blank comparison");
const output=process.argv[2];
if(!output) throw new Error("Usage: node scripts/build-quote-workbook.mjs /absolute/output.xlsx");
for(const [s,filled] of [[example,true],[blank,false]]){
 s.showGridLines=false;
 const v=(cell,value)=>s.getRange(cell).values=[[value]];
 const f=(cell,formula)=>s.getRange(cell).formulas=[[formula]];
 const rng=s.getRange("B2:D24");rng.format.font={name:"Helvetica Neue",size:10};rng.format.rowHeight=14;rng.format.verticalAlignment="center";
 s.getRange("A:A").format.columnWidth=2.83203125;s.getRange("B:B").format.columnWidth=47;s.getRange("C:D").format.columnWidth=23;
 v("B2","Extension quote comparison");s.getRange("B2:D2").format.borders={bottom:{style:"thin",color:"#0096A1"}};s.getRange("B2").format.font={size:14,bold:true,color:"#062E62"};
 v("B3",s.name);v("B5","Version 1.0 (21 Dec 2026) | Project Cost Lab");v("B6",filled?"Fictional 20 m² extension; amounts are illustrative.":"Enter ex-VAT amounts. Use 0 only for confirmed none.");
 v("B7","Use matching drawings and scope. Add omitted items separately.");
 s.getRange("B9:D9").values=[["Scope / calculation","Quote A","Quote B"]];s.getRange("B9:D9").format.fill="#062E62";s.getRange("B9:D9").format.font={color:"#FFFFFF",bold:true,size:10};s.getRange("C9:D9").format.horizontalAlignment="center";
 const labels=["Core building works (quoted)","Kitchen fit-out (quoted)","Professional fees (quoted)","Original quote ex-VAT","Kitchen fit-out (missing scope allowance)","Professional fees (missing scope allowance)","Comparable scope ex-VAT","Illustrative VAT rate","VAT amount","Comparable scope incl. VAT","Contingency rate","Contingency amount","Comparable homeowner budget","Difference (A minus B)"];
 s.getRange("B10:B23").values=labels.map(x=>[x]);
 if(filled){s.getRange("C10:D12").values=[[60000,57000],[0,12000],[0,6000]];s.getRange("C14:D15").values=[[12000,0],[6000,0]];s.getRange("C17:D17").values=[[.2,.2]];s.getRange("C20:D20").values=[[.1,.1]];}
 for(const col of ["C","D"]){
  f(col+"13",`=IF(COUNT(${col}10:${col}12)=3,SUM(${col}10:${col}12),"")`);
  f(col+"16",`=IF(COUNT(${col}13:${col}15)=3,SUM(${col}13:${col}15),"")`);
  f(col+"18",`=IF(COUNT(${col}16:${col}17)=2,${col}16*${col}17,"")`);
  f(col+"19",`=IF(COUNT(${col}16,${col}18)=2,SUM(${col}16,${col}18),"")`);
  f(col+"21",`=IF(COUNT(${col}19:${col}20)=2,${col}19*${col}20,"")`);
  f(col+"22",`=IF(COUNT(${col}19,${col}21)=2,SUM(${col}19,${col}21),"")`);
 }
 f("C23",'=IF(COUNT(C22:D22)=2,C22-D22,"")');
 s.getRange("C10:D23").setNumberFormat('"£"#,##0.00;("£"#,##0.00);£0.00');s.getRange("C17:D17").setNumberFormat("0%");s.getRange("C20:D20").setNumberFormat("0%");
 s.getRange("C10:D23").format.horizontalAlignment="right";
 for(const a of ["C10:D12","C14:D15","C17:D17","C20:D20"])s.getRange(a).format.fill="#FFF1CC";
 for(const row of [13,16,19,22,23]){s.getRange(`B${row}:D${row}`).format.font.bold=true;s.getRange(`B${row}:D${row}`).format.borders={top:{style:"thin",color:"#9AB7BC"}};}
 s.getRange("B22:D22").format.fill="#D8F0EF";
 v("B25","Confirm VAT per item before use. If mixed, separate line items.");
 v("B26","Contingency is a reserve, not part of the builder's quoted price.");
 v("B27","Enter missing scope as positive costs; do not double-count included items.");
 v("B28","Confirm planning, building control, exclusions and payment terms in writing.");
 v("B29","No private data needed. Not a quotation. Keep the file locally.");
 s.getRange("B25:D29").format.font={name:"Helvetica Neue",size:10,color:"#334155"};
}
wb.recalculate();
console.log("Example",example.getRange("C22:D23").values,"Blank",blank.getRange("C22:D23").values);
if(example.getRange("C22").values[0][0]!==102960||example.getRange("D22").values[0][0]!==99000||example.getRange("C23").values[0][0]!==3960)throw Error("Totals mismatch");
example.getRange("C14").values=[[13000]];wb.recalculate();if(example.getRange("C22").values[0][0]!==104280)throw Error("Recalculation mismatch");example.getRange("C14").values=[[12000]];wb.recalculate();
if(process.env.PCL_WORKBOOK_PREVIEW) for(const s of [example,blank]){const blob=await wb.render({sheetName:s.name,range:"A1:D29",scale:1.5});await fs.writeFile(output+"."+s.name+".png",new Uint8Array(await blob.arrayBuffer()));}
console.log((await wb.inspect({kind:"match",searchTerm:"#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A|#NUM!|#NULL!",options:{useRegex:true,maxResults:50}})).ndjson);
await (await SpreadsheetFile.exportXlsx(wb)).save(output);
