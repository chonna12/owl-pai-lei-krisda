const balance = document.querySelector('#wallet-balance');
const status = document.querySelector('#wallet-status');
const deposit = document.querySelector('#wallet-deposit');
const withdraw = document.querySelector('#wallet-withdraw');
const withdrawHint = document.querySelector('#wallet-withdraw-hint');
const history = document.querySelector('#wallet-history');
const labels = {
  deposit: 'Demo top-up',
  withdrawal: 'Demo withdrawal',
  purchase: 'Order payment',
  sale: 'Order earnings',
  refund: 'Order refund',
};
const dialog = document.querySelector('#wallet-dialog');
const form = document.querySelector('#wallet-transaction');
const amountInput = document.querySelector('#wallet-amount');
const errorText = document.querySelector('#wallet-dialog-error');
const cancel = document.querySelector('#wallet-dialog-cancel');
const submit = document.querySelector('#wallet-dialog-confirm');
let pending;
let action;
let available = '0';

async function request(path, body) {
  const response = await fetch(
    path,
    body && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  return data;
}

async function loadWallet(message = '') {
  const data = await request('/api/owl-coin');
  balance.textContent = Number(data.balance).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  available = data.balance;
  deposit.disabled = !data.enabled;
  withdraw.disabled = !data.enabled || !data.canWithdraw || Number(data.balance) <= 0;
  withdrawHint.textContent = !data.enabled
    ? ''
    : !data.canWithdraw
      ? 'Withdrawals are available to active sellers.'
      : Number(data.balance) <= 0
        ? 'No Owl Coin available to withdraw.'
        : '';
  status.textContent =
    message || (data.enabled ? '' : 'Demo top-ups and withdrawals are disabled.');
  history.replaceChildren(
    ...data.entries.map((entry) => {
      const item = document.createElement('li');
      const sign = Number(entry.amount) > 0 ? '+' : '';
      item.textContent =
        labels[entry.kind] +
        ' · ' +
        sign +
        entry.amount +
        ' Owl Coin · ' +
        new Date(entry.created_at).toLocaleString();
      return item;
    }),
  );
  if (!data.entries.length) {
    const empty = document.createElement('li');
    empty.textContent = 'No transactions yet.';
    history.append(empty);
  }
}

function openTransaction(kind) {
  action = kind;
  const isDeposit = kind === 'deposit';
  document.querySelector('#wallet-dialog-title').textContent = isDeposit
    ? 'Top up Owl Coin'
    : 'Withdraw Owl Coin';
  amountInput.max = isDeposit ? '999999.99' : available;
  amountInput.value = isDeposit ? '' : available;
  errorText.textContent = '';
  dialog.showModal();
}

deposit.addEventListener('click', () => openTransaction('deposit'));
withdraw.addEventListener('click', () => openTransaction('withdrawal'));
cancel.addEventListener('click', () => dialog.close());
dialog.addEventListener('cancel', (event) => {
  if (submit.disabled) event.preventDefault();
});
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  const amount = amountInput.value;
  if (!pending || pending.action !== action || pending.amount !== amount)
    pending = { action, amount, reference: crypto.randomUUID() };
  submit.disabled = cancel.disabled = amountInput.disabled = true;
  errorText.textContent = '';
  try {
    await request('/api/owl-coin/' + action, { amount, reference: pending.reference });
    pending = null;
    dialog.close();
    await loadWallet(action === 'deposit' ? 'Demo top-up recorded.' : 'Demo withdrawal recorded.');
  } catch (error) {
    (dialog.open ? errorText : status).textContent = error.message;
  } finally {
    submit.disabled = cancel.disabled = amountInput.disabled = false;
  }
});

loadWallet().catch((error) => {
  status.textContent = error.message || 'Unable to load wallet.';
});
