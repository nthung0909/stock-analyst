

let STOCK_MAP = {};

async function loadStockList() {
  try {
    const res = await fetch(
      "https://ezir.fpts.com.vn/ThongTinDoanhNghiep/ThongTinCompanyViEn?culture=vi-VN&{}",
      {
        method: "GET",
      }
    );
    const data = await res.json();

    STOCK_MAP = data.reduce((acc, item) => {
      acc[item.astock_CODE.toUpperCase()] = item.acpnyid;
      return acc;
    }, {});
  } catch (err) {
    console.error("Load stock list failed", err);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadStockList();

  const input = document.getElementById("stockId");
  if (input) {
    input.focus();
    input.select();
  }
});

function parseNumber(str) {
  if (!str || str.trim() === "-") return null;
  if (str.includes("%")) return str;

  let isNegative = str.includes("(");
  let num = str.replace(/[(),\s]/g, "").replace(/&nbsp;/g, "");
  num = Number(num);

  return isNegative ? -num : num;
}

function getYears(doc) {
  const headers = doc.querySelectorAll("#t0 td.reportTitle span");
  return Array.from(headers).map((el) => el.textContent.trim());
}

function formatNumber(value) {
  if (value === null || value === undefined) return "";

  const abs = Math.abs(value);
  let num;

  if (abs >= 10_000_000) {
    num = value / 1_000_000_000;
  } else {
    num = value;
  }

  num = Math.round(num * 1000) / 1000;
  let [integer, decimal] = num?.toString()?.split(".");
  integer = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  if (decimal) {
    decimal = decimal.padEnd(3, "0").slice(0, 3);
    return `${integer},${decimal}`;
  }

  return integer;
}

function roundTo3(num) {
  return Math.round(num * 1000) / 1000;
}

function addDot(str) {
  return str.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function getRowDataFuzzy(doc, keyword, isParseNumber = true) {
  const rows = Array.from(doc.querySelectorAll('[id^="t"]'))
    .filter(el => /^t\d+$/.test(el.id));
  if (rows?.length < 2) return null;

  for (let table of rows) {
    const text = table.textContent.trim();

    if (text.includes(keyword)) {
      const cells = Array.from(table.querySelectorAll("tr > td"));
      cells.shift();
      if(!isParseNumber) return Array.from(cells).map((el) => el.textContent?.trim() || "");
      return Array.from(cells).map((el) => parseNumber(el.textContent));
    }
  }
  return [];
}

function extractData(doc) {
  const years = getYears(doc);
  const result = {};

  const netInterestIncome = getRowDataFuzzy(doc, "Thu nhập lãi thuần");
  const totalAssets = getRowDataFuzzy(doc, "Tổng tài sản");
  const equity = getRowDataFuzzy(doc, "Nguồn vốn chủ sở hữu");
  const netProfit = getRowDataFuzzy(doc, "Lợi nhuận sau thuế");
  const eps = getRowDataFuzzy(doc, "EPS cơ bản");
  const bvps = getRowDataFuzzy(doc, "Giá trị sổ sách (BVPS)");

  const pe_year = getRowDataFuzzy(doc, "P/E");
  const pb_year = getRowDataFuzzy(doc, "P/B");
  const cir = getRowDataFuzzy(doc, "Chi phí hoạt động/ Tổng thu nhập", false);
  const roa = getRowDataFuzzy(doc, "ROA", false);
  const roe = getRowDataFuzzy(doc, "ROE", false);
  const nim = getRowDataFuzzy(doc, "NIM", false);
  const npl = getRowDataFuzzy(doc, "nợ xấu");
  const llr = getRowDataFuzzy(doc, "LLCR");

  years.forEach((year, i) => {
    result[year] = {
      NII: netInterestIncome[i],
      TotalAssets: totalAssets[i],
      averageTotalAsset: totalAssets[i + 1]
        ? (totalAssets[i] + totalAssets[i + 1]) / 2
        : totalAssets[i],
      Equity: equity[i],
      NetProfit: netProfit[i],
      EPS: eps[i],
      BVPS: bvps[i],
      PE_year: pe_year[i],
      PB_year: pb_year[i],
      CIR: cir[i],
      ROA: roa[i],
      ROE: roe[i],
      NPL: npl[i],
      LLR: llr[i],
      NIM: nim[i],
    };
  });

  return result;
}

function calculateMetrics(data) {
  const result = {};

  for (let year in data) {
    const d = data[year];
    result[year] = {
      NII: formatNumber(d.NII),
      TotalAssets: formatNumber(d.TotalAssets),
      Equity: formatNumber(d.Equity),
      NetProfit: formatNumber(d.NetProfit),
      EPS: formatNumber(d.EPS),
      BVPS: formatNumber(d.BVPS),
      PE_year: formatNumber(d.PE_year),
      PB_year: formatNumber(d.PB_year),
      CIR: d.CIR ? `${formatNumber(d.CIR.split("%")[0])}` : "",
      ROA: d.ROA ? `${formatNumber(d.ROA.split("%")[0])}` : "",
      ROE: d.ROE ? `${formatNumber(d.ROE.split("%")[0])}` : "",
      NPL: formatNumber(d.NPL),
      LLR: formatNumber(d.LLR),
      NIM: d.NIM ? `${formatNumber(d.NIM.split("%")[0])}` : "",
    };

    const nim = Number(d.NIM?.split("%")[0]);
    if (d.averageTotalAsset && nim > 6) {
      result[year].NIM = `${formatNumber(roundTo3((d.NII * 100) / d.averageTotalAsset))}%`;
    }
  }

  return result;
}

function runWithHTML(html) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const rawData = extractData(doc);
  const finalData = calculateMetrics(rawData);

  return finalData;
}

// ===== FIX DUY NHẤT: getHTML phải return =====
async function getHTML(
  stockId,
  fy = "2025",
  cn = "6",
  pd = "0",
  dt = "1",
  un = "1"
) {
  const url = `https://ezsearch.fpts.com.vn/Services/EzData/ProcessLoadRuntime.aspx?s=${stockId}&cGroup=Finance&cPath=Services/EzData/FinanceReport&ReportID=Rat&pd=${pd}&dt=${dt}&fy=${fy}&cn=${cn}&un=${un}`;

  try {
    const res = await fetch(url, { method: "POST" });
    return await res.text();
  } catch (err) {
    console.error(err);
    return null;
  }
}

// ===== render =====
function renderTable(data, container) {
  const years = Object.keys(data);
  const reverseYears = [];
  for(const y of years) {
    debugger;
    reverseYears.unshift(y);
  }

  reverseYears.pop();
  if (!reverseYears.length) {
    container.innerHTML = "Không có dữ liệu";
    return;
  }

  const metrics = Object.keys(data[reverseYears[0]]);
  let html = `<div class="table-wrapper"><table><thead><tr><th>Metric</th>`;

  // header = years
  reverseYears.forEach((y) => {
    html += `<th>${y}</th>`;
  });

  html += `</tr></thead><tbody>`;

  // rows = metrics
  metrics.forEach((m) => {
    html += `<tr><td>${m}</td>`;

    reverseYears.forEach((y) => {
      let value = data[y][m];
      if(value?.includes("NaN") || value?.includes("-")) value = "";
      html += `<td>${value ?? ""}</td>`;
    });

    html += `</tr>`;
  });

  html += `</tbody></table></div>`;

  container.innerHTML = html;

  // show copy button
  document.getElementById("copyBtn").classList.remove("hidden");
}

// ===== UI =====
document.getElementById("form").addEventListener("submit", async (e) => {
  e.preventDefault();

  const errorDiv = document.getElementById("error");
  let stockId = document.getElementById("stockId").value;
  const loading = document.getElementById("loading");
  stockId = STOCK_MAP[stockId?.toUpperCase()];
  if (!stockId) {
    errorDiv.innerHTML = "⚠️ Mã cổ phiếu không hợp lệ";
    errorDiv.classList.remove("hidden");
    loading.classList.add("hidden");
    return;
  }


  const year = document.getElementById("year").value;
  const count = document.getElementById("count").value;
  const resultDiv = document.getElementById("result");

  // reset UI
  loading.classList.remove("hidden");
  resultDiv.innerHTML = "";
  errorDiv.classList.add("hidden");
  errorDiv.innerHTML = "";

  try {
    const html = await getHTML(stockId, year, count);

    // ===== CASE 1: API FAIL =====
    if (!html || html.length < 50) {
      throw new Error("API không trả về dữ liệu hợp lệ");
    }

    const data = runWithHTML(html);

    // ===== CASE 2: PARSE FAIL =====
    if (!data || Object.keys(data).length === 0) {
      throw new Error("Không parse được dữ liệu");
    }

    // ===== CASE 3: DATA RỖNG =====
    const hasValue = Object.values(data).some((year) =>
      Object.values(year).some((v) => v !== null && v !== "")
    );

    if (!hasValue) {
      throw new Error("Dữ liệu trống");
    }

    renderTable(data, resultDiv);
  } catch (err) {
    console.error(err);

    errorDiv.innerHTML = `⚠️ ${err.message || "Có lỗi xảy ra"}`;
    errorDiv.classList.remove("hidden");
  }

  loading.classList.add("hidden");
});

document.getElementById("copyBtn").addEventListener("click", async (e) => {
  const btn = e.target;
  const table = document.querySelector("table");
  if (!table) return;

  const originalText = btn.innerText;

  try {
    // ===== clone + inline style =====
    const clonedTable = table.cloneNode(true);

    clonedTable.querySelectorAll("th, td").forEach((cell) => {
      const style = window.getComputedStyle(cell);

      cell.style.backgroundColor = style.backgroundColor;
      cell.style.color = style.color;
      cell.style.fontWeight = style.fontWeight;
      cell.style.textAlign = style.textAlign;
      cell.style.border = "1px solid #ddd";
      cell.style.padding = "4px";
    });
    clonedTable.style.borderCollapse = "collapse";

    clonedTable.querySelectorAll("th").forEach((th) => {
      th.style.backgroundColor = "#2f80ed";
      th.style.color = "#ffffff";
      th.style.fontWeight = "bold";
    });
    
    clonedTable.querySelectorAll("tbody tr").forEach(ele => {
      const td = ele.querySelector("td");
      td.style.backgroundColor = "#2f80ed";
      td.style.color = "#ffffff";
      td.style.fontWeight = "bold";
    });

    const html = clonedTable.outerHTML;

    let text = "";
    table.querySelectorAll("tr").forEach((row) => {
      const cols = row.querySelectorAll("th, td");
      text +=
        Array.from(cols)
          .map((c) => c.innerText.trim())
          .join("\t") + "\n";
    });

    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ]);

    // ===== SUCCESS UI =====
    btn.innerText = "✅ Copied";
    btn.style.background = "#2ecc71";
  } catch (err) {
    console.error(err);

    // ===== FAIL UI =====
    btn.innerText = "❌ Failed";
    btn.style.background = "#e74c3c";
  }

  // reset sau 1.5s
  setTimeout(() => {
    btn.innerText = originalText;
    btn.style.background = "";
  }, 1500);
});
