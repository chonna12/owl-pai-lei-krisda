const role = document.body.dataset.staffRole;
const isAdmin = role === 'admin';
const list = document.querySelector('#staff-list');
const status = document.querySelector('#staff-status');
const logout = document.querySelector('#staff-logout');
const qcStages = {
  awaiting_qc: ['Ready to inspect', 'inspect'],
  ready_to_ship: ['QC passed · Ship to buyer', 'pass'],
  qc_failed: ['QC failed · Return to seller', 'fail'],
  inbound: ['Incoming · Mark received', 'incoming'],
  return_in_transit: ['Returning · Confirm delivery', 'incoming'],
};
const qcStageOrder = Object.keys(qcStages);

function element(tag, text) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

async function request(path, body) {
  const options =
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        };
  const res = await fetch(path, options);
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Request failed.');
  return data;
}

function gallery(photos) {
  const group = element('div');
  group.className = 'owl-photo-gallery';
  for (const [index, photo] of photos.entries()) {
    if (!/^data:image\/(png|jpeg|webp);base64,/.test(photo)) continue;
    const image = element('img');
    image.src = photo;
    image.alt = 'Seller photo ' + (index + 1);
    image.loading = 'lazy';
    const link = element('a');
    link.href = photo;
    link.download = 'seller-photo-' + (index + 1) + '.' + photo.split(/[\/;]/)[1];
    link.title = 'Download full photo';
    link.append(image);
    group.append(link);
  }
  return group.childElementCount ? group : element('p', 'No seller photos attached.');
}

function field(form, label, tag, properties = {}) {
  const wrapper = element('label', label);
  const control = Object.assign(element(tag), properties);
  wrapper.append(control);
  form.append(wrapper);
  return control;
}

function select(form, label, choices) {
  const control = field(form, label, 'select');
  for (const [value, labelText] of choices) {
    control.add(new Option(labelText, value));
  }
  return control;
}

function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error('Unable to read image.'));
    reader.readAsDataURL(file);
  });
}

function card(row) {
  const id = isAdmin ? row.offer_id : row.order_id;
  const article = element('article');
  article.className = 'staff-card';
  article.append(
    element('h2', '#' + id + ' · ' + row.name),
    element('p', [row.size, row.color, row.condition].filter(Boolean).join(' · ')),
  );
  if (!isAdmin && qcStages[row.fulfillment_status]) {
    const [label, tone] = qcStages[row.fulfillment_status];
    const badge = element('span', label);
    badge.className = 'staff-stage staff-stage-' + tone;
    article.append(badge);
  }
  if (isAdmin) {
    article.append(
      element(
        'p',
        row.seller_name + ' · THB ' + row.asking_price + ' · Qty ' + row.available_quantity,
      ),
    );
    if (row.condition_notes) article.append(element('p', row.condition_notes));
  }
  article.append(
    element('p', 'Defects: ' + (row.defects || 'Not provided')),
    gallery(row.photos || []),
  );
  const form = element('form');
  const message = element('p');
  message.setAttribute('role', 'alert');
  let submit;
  let action;
  if (isAdmin) {
    const decision = select(form, 'Decision', [
      ['approve', 'Approve'],
      ['reject', 'Reject'],
    ]);
    const reason = field(form, 'Review note (required for rejection)', 'textarea', {
      maxLength: 2000,
    });
    submit = element('button', 'Save decision');
    action = () =>
      request('/api/admin/offers/' + id + '/review', {
        decision: decision.value,
        reason: reason.value,
      });
  } else if (row.fulfillment_status === 'inbound') {
    submit = element('button', 'Mark received at hub');
    action = () => request('/api/qc/orders/' + id + '/receive', {});
  } else if (row.fulfillment_status === 'return_in_transit') {
    submit = element('button', 'Confirm return delivered');
    action = () => request('/api/qc/orders/' + id + '/return-delivered', {});
  } else if (['ready_to_ship', 'qc_failed'].includes(row.fulfillment_status)) {
    const toBuyer = row.fulfillment_status === 'ready_to_ship';
    const carrier = field(form, 'Carrier', 'input', { required: true, maxLength: 80 });
    const tracking = field(form, 'Tracking number', 'input', { required: true, maxLength: 120 });
    submit = element('button', toBuyer ? 'Ship to buyer' : 'Return to seller');
    action = () =>
      request('/api/qc/orders/' + id + '/ship', {
        direction: toBuyer ? 'buyer' : 'seller',
        carrier: carrier.value,
        tracking: tracking.value,
      });
  } else {
    const result = select(form, 'Inspection result', [
      ['pass', 'Pass'],
      ['fail', 'Fail'],
    ]);
    const score = field(form, 'Score (1–5)', 'input', {
      type: 'number',
      min: '1',
      max: '5',
      required: true,
    });
    const notes = field(form, 'Inspection notes', 'textarea', { required: true, maxLength: 2000 });
    const evidence = field(form, 'Evidence photos', 'input', {
      type: 'file',
      accept: 'image/jpeg,image/png,image/webp',
      multiple: true,
      required: true,
    });
    submit = element('button', 'Save inspection');
    action = async () => {
      const files = [...evidence.files];
      if (!files.length || files.length > 3 || files.some((f) => f.size > 2 * 1024 * 1024))
        throw Error('Choose 1–3 photos, up to 2 MB each.');
      const photos = await Promise.all(files.map(fileData));
      return request('/api/qc/orders/' + id + '/inspect', {
        result: result.value,
        score: Number(score.value),
        notes: notes.value,
        photos,
      });
    };
  }
  form.append(submit, message);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    message.textContent = '';
    try {
      await action();
      await load('Saved successfully.');
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
  article.append(form);
  return article;
}

async function load(prefix = '') {
  try {
    const { rows } = await request(isAdmin ? '/api/admin/offers' : '/api/qc/orders');
    if (!isAdmin) {
      rows.sort(
        (a, b) =>
          qcStageOrder.indexOf(a.fulfillment_status) - qcStageOrder.indexOf(b.fulfillment_status),
      );
    }
    list.replaceChildren(...rows.map(card));
    status.textContent = [
      prefix,
      rows.length ? rows.length + ' items to process.' : 'No items to process.',
    ]
      .filter(Boolean)
      .join(' ');
  } catch (error) {
    list.replaceChildren();
    status.textContent = error.message;
  }
}

logout.addEventListener('click', async () => {
  try {
    await request('/api/logout', {});
    window.location.replace('/');
  } catch (error) {
    status.textContent = error.message;
  }
});

async function loadIdentityRequests(prefix = '') {
  const list = document.querySelector('#identity-list');
  const status = document.querySelector('#identity-status');
  try {
    const { rows } = await request('/api/admin/identity');
    list.replaceChildren(...rows.map(identityCard));
    status.textContent =
      prefix || (rows.length ? rows.length + ' pending.' : 'No pending requests.');
  } catch (error) {
    status.textContent = error.message;
  }
}

function identityCard(row) {
  const path = '/api/admin/identity/' + row.user_id;
  const article = element('article');
  article.className = 'staff-card';
  const photoLink = element('a', 'View ID card');
  photoLink.href = path + '/photo';
  photoLink.target = '_blank';
  photoLink.rel = 'noopener noreferrer';
  article.append(element('h3', row.full_name), element('p', row.email), photoLink);

  const form = element('form');
  const decision = select(form, 'Decision', [
    ['approve', 'Approve'],
    ['reject', 'Reject'],
  ]);
  const reason = field(form, 'Review note (required for rejection)', 'textarea', {
    maxLength: 2000,
  });
  const submit = element('button', 'Save identity decision');
  const message = element('p');
  message.setAttribute('role', 'alert');
  form.append(submit, message);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await request(path + '/review', { decision: decision.value, reason: reason.value });
      await loadIdentityRequests('Identity decision saved.');
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
  article.append(form);
  return article;
}

async function loadCancellations(prefix = '') {
  const list = document.querySelector('#cancellation-list');
  const status = document.querySelector('#cancellation-status');
  try {
    const { rows } = await request('/api/admin/cancellations');
    list.replaceChildren(
      ...rows.map((row) => {
        const article = element('article');
        article.className = 'staff-card';
        article.append(
          element('h3', 'Order #' + row.order_id + ' · ' + row.name),
          element('p', row.cancellation_reason),
        );
        const form = element('form');
        const decision = select(form, 'Decision', [
          ['reject', 'Reject'],
          ['approve', 'Approve'],
        ]);
        const eligible = ['awaiting_payment', 'awaiting_seller_shipment'].includes(
          row.fulfillment_status,
        );
        decision.options[1].disabled = !eligible;
        if (!eligible)
          article.append(element('p', 'The seller has already handed over this item.'));
        const submit = element('button', 'Save cancellation decision');
        const message = element('p');
        message.setAttribute('role', 'alert');
        form.append(submit, message);
        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          submit.disabled = true;
          try {
            await request('/api/admin/cancellations/' + row.order_id + '/review', {
              decision: decision.value,
            });
            await Promise.all([loadCancellations('Cancellation decision saved.'), loadRefunds()]);
          } catch (error) {
            message.textContent = error.message;
          } finally {
            submit.disabled = false;
          }
        });
        article.append(form);
        return article;
      }),
    );
    status.textContent =
      prefix || (rows.length ? rows.length + ' pending.' : 'No pending requests.');
  } catch (error) {
    status.textContent = error.message;
  }
}

async function loadRefunds(prefix = '') {
  const list = document.querySelector('#refund-list');
  const status = document.querySelector('#refund-status');
  try {
    const { rows, enabled } = await request('/api/admin/refunds');
    status.textContent = [
      prefix,
      enabled ? 'Demo mode · no money moves.' : 'Demo refunds are disabled.',
      rows.length ? '' : 'No refund records.',
    ]
      .filter(Boolean)
      .join(' ');
    list.replaceChildren(
      ...rows.map((row) => {
        const article = element('article');
        article.className = 'staff-card';
        const coin = row.method === 'owl_coin';
        const label = {
          requested: 'Requested',
          approved: 'Approved',
          paid: coin ? 'Owl Coin returned' : 'Demo refund recorded',
        }[row.status];
        article.append(
          element('h3', 'Order #' + row.order_id + ' · ' + row.name),
          element('p', row.amount + (coin ? ' Owl Coin' : ' THB') + ' · ' + label),
          element('p', row.reason),
        );
        if (row.transfer_reference) article.append(element('p', row.transfer_reference));
        if (!enabled || row.status === 'paid') return article;

        const approve = row.status === 'requested';
        const button = element(
          'button',
          approve ? 'Approve refund' : coin ? 'Return Owl Coin' : 'Record demo refund',
        );
        button.type = 'button';
        const message = element('p');
        message.setAttribute('role', 'alert');
        button.addEventListener('click', async () => {
          button.disabled = true;
          try {
            await request('/api/admin/refunds/' + row.refund_id + '/review', {
              action: approve ? 'approve' : 'pay',
            });
            await loadRefunds(
              approve ? 'Refund approved.' : coin ? 'Owl Coin returned.' : 'Demo refund recorded.',
            );
          } catch (error) {
            message.textContent = error.message;
          } finally {
            button.disabled = false;
          }
        });
        article.append(button, message);
        return article;
      }),
    );
  } catch (error) {
    status.textContent = error.message;
  }
}

async function start() {
  try {
    const { user } = await request('/api/me');
    logout.hidden = false;
    if (isAdmin ? !user.isAdmin : !user.isQc)
      throw Error('This account does not have access to this workspace.');
    await Promise.all([
      load(),
      isAdmin
        ? Promise.all([loadIdentityRequests(), loadCancellations(), loadRefunds()])
        : undefined,
    ]);
  } catch (error) {
    status.textContent = error.message;
  }
}

start();
