const tg = window.Telegram.WebApp;
tg.ready();
tg.expand();

const products = [
  { id: 'p1', name: 'محصول ۱', price: 100000 },
  { id: 'p2', name: 'محصول ۲', price: 250000 }
];

const productsEl = document.getElementById('products');

products.forEach((product) => {
  const div = document.createElement('div');
  div.className = 'product';
  div.innerHTML = `
    <label>
      <input type="checkbox" value="${product.id}" />
      <span>${product.name}</span>
    </label>
    <strong>${product.price.toLocaleString('fa-IR')} تومان</strong>
  `;
  productsEl.appendChild(div);
});

document.getElementById('sendOrder').addEventListener('click', () => {
  const selectedIds = [
    ...document.querySelectorAll('input[type=checkbox]:checked')
  ].map((el) => el.value);

  if (!selectedIds.length) {
    tg.showAlert('حداقل یک محصول انتخاب کنید.');
    return;
  }

  const selectedProducts = products.filter((p) =>
    selectedIds.includes(p.id)
  );

  const order = {
    type: 'order',
    items: selectedProducts,
    total: selectedProducts.reduce((sum, p) => sum + p.price, 0),
    createdAt: Date.now()
  };

  tg.sendData(JSON.stringify(order));
  tg.close();
});

document.getElementById('support').addEventListener('click', () => {
  tg.sendData(
    JSON.stringify({
      type: 'support',
      message: 'درخواست پشتیبانی از مینی‌اپ',
      createdAt: Date.now()
    })
  );
  tg.close();
});
