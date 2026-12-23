import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { accountApi } from './accountApi.js';

async function upload(file,scope) {
  const signed = await accountApi(scope+'/upload-signature',{method:'POST'});
  const data = new FormData();
  for (const key of ['folder','timestamp','signature']) data.append(key,signed[key]);
  data.append('api_key',signed.apiKey);
  data.append('file',file);
  const response = await fetch('https://api.cloudinary.com/v1_1/'+signed.cloudName+'/image/upload',{method:'POST',body:data});
  const image = await response.json();
  if (!response.ok || !image.secure_url) throw new Error('Image upload failed. Check the image and Cloudinary settings.');
  return image.secure_url;
}

export default function ProductEditor({ product, categories, scope }) {
  const navigate = useNavigate();
  const [photos,setPhotos] = useState(product?.gallery?.length ? product.gallery : product?.image_url?[product.image_url]:[]);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  async function choose(event) {
    const files = [...event.target.files];
    event.target.value='';
    if (files.length+photos.length>6 || files.some(f=>!['image/jpeg','image/png'].includes(f.type) || f.size>5*1024*1024)) {
      return setError('Use up to six JPG or PNG images, each no larger than 5 MB.');
    }
    setBusy('Uploading…');setError('');
    try {
      for (const file of files) {
        const src = await upload(file,scope);
        setPhotos(old=>[...new Set([...old,src])]);
      }
    } catch(err) {setError(err.message);}
    finally {setBusy('');}
  }
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy('Saving…');setError('');
    try {
      await accountApi(scope+'/products'+(product?'/'+product.id:''),{
        method:product?'PUT':'POST',
        body:JSON.stringify({...fields,price:Number(fields.price),stock:Number(fields.stock),
          categoryId:Number(fields.categoryId),oldPrice:fields.oldPrice?Number(fields.oldPrice):null,gallery:photos}),
      });
      navigate('/'+scope+'?tab=products');
    } catch(err) {setError(err.message);setBusy('');}
  }
  return <form onSubmit={save} className="manage-pair">
    <section>
      <h2>Product information</h2>
      <label>Product name<input name="name" maxLength={160} required defaultValue={product?.name} /></label>
      <label>Brand<input name="brand" maxLength={80} defaultValue={product?.brand || ''} /></label>
      <label>Category<select name="categoryId" defaultValue={product?.categoryId || ''} required>
        <option value="">Choose category</option>
        {categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label>Description<textarea name="description" rows="3" defaultValue={product?.description || ''} /></label>
      <div className="manage-tools">
        <label>Price (₦)<input type="number" name="price" min="0" step="0.01" required defaultValue={product?.price} /></label>
        <label>Old price (₦)<input type="number" name="oldPrice" min="0" step="0.01" defaultValue={product?.oldPrice || ''} /></label>
      </div>
      <label>Stock<input type="number" name="stock" min="0" step="1" required defaultValue={product?.stock} /></label>
      <label>Variation<input name="variation" maxLength={120} placeholder="Colour or size" defaultValue={product?.variation || ''} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="manage-tools"><button disabled={!!busy} className="btn jp-btn">{busy || 'Save product'}</button>
        <Link to={'/'+scope+'?tab=products'}>Cancel</Link></div>
    </section>
    <section><h2>Product images</h2>
      <label className="manage-upload">Upload product images
        <input type="file" accept="image/jpeg,image/png" multiple disabled={!!busy} onChange={choose} />
      </label>
      <small>JPG or PNG · 5 MB each · Up to six images</small>
      {photos.map((src,i)=><div key={src} className="manage-photo">
        <img src={src} alt={'Product photo '+(i+1)} />
        {i===0?<strong>Primary</strong>:<button type="button" disabled={!!busy}
          onClick={()=>setPhotos([src,...photos.filter(p=>p!==src)])}>Make primary</button>}
        <button type="button" disabled={!!busy} onClick={()=>setPhotos(photos.filter(p=>p!==src))}>Remove</button>
      </div>)}
    </section>
  </form>;
}
