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

export default function ProductEditor({ product, categories, scope, photosOnly=false }) {
  const navigate = useNavigate();
  const [photos,setPhotos] = useState(product?.gallery?.length ? product.gallery : product?.image_url?[product.image_url]:[]);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  async function choose(event,replaceIndex=null) {
    const files = [...event.target.files];
    event.target.value='';
    if(!files.length || busy) return;
    if (files.length+photos.length-(replaceIndex===null?0:1)>6 || files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type) || f.size>5*1024*1024)) {
      return setError('Use up to six JPG, PNG or WebP images, each no larger than 5 MB.');
    }
    setBusy('Uploading…');setError('');
    try {
      for (const [i,file] of files.entries()) {
        setBusy('Uploading '+(i+1)+' of '+files.length+'…');
        const src = await upload(file,scope);
        setPhotos(old=>replaceIndex===null?[...new Set([...old,src])]:
          old.map((photo,index)=>index===replaceIndex?src:photo));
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
      if(photosOnly) {
        await accountApi(scope+'/products/'+product.id+'/photos',{
          method:'PATCH',body:JSON.stringify({gallery:photos})
        });
      } else await accountApi(scope+'/products'+(product?'/'+product.id:''),{
        method:product?'PUT':'POST',
        body:JSON.stringify({...fields,price:Number(fields.price),stock:Number(fields.stock),
          categoryId:Number(fields.categoryId),oldPrice:fields.oldPrice?Number(fields.oldPrice):null,gallery:photos}),
      });
      navigate('/'+scope+'?tab=products');
    } catch(err) {setError(err.message);setBusy('');}
  }
  const back='/'+scope+'?tab=products';
  return <form onSubmit={save} className={photosOnly?'photos-only':'manage-pair'}>
    {!photosOnly && <section>
      <h2>Product information</h2>
      <label>Product name<input name="name" maxLength={160} required defaultValue={product?.name} /></label>
      <label>Brand<input name="brand" maxLength={80} defaultValue={product?.brand || ''} /></label>
      <label>Category<select name="categoryId" defaultValue={product?.categoryId || ''} required>
        <option value="">Choose category</option>
        {categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>
      <label>Description<textarea name="description" rows="3" defaultValue={product?.description || ''} /></label>
      <div className="manage-tools">
        <label>Price (₦)<input type="number" name="price" readOnly={!!product?.options?.length} min="0" step="0.01" required defaultValue={product?.price} /></label>
        <label>Old price (₦)<input type="number" name="oldPrice" min="0" step="0.01" defaultValue={product?.oldPrice || ''} /></label>
      </div>
      <label>Stock<input type="number" name="stock" readOnly={!!product?.options?.length} min="0" step="1" required defaultValue={product?.stock} /></label>
      {!!product?.options?.length&&<p>Stock and starting price come from the seller’s options. <Link to="/studio">Seller tools</Link></p>}
      <label>Variation<input name="variation" maxLength={120} placeholder="Colour or size" defaultValue={product?.variation || ''} /></label>
      <div className="manage-tools"><button disabled={!!busy} className="btn jp-btn">{busy || 'Save product'}</button>
        <Link to={back}>Cancel</Link></div>
    </section>}
    <section className="photo-editor">
      <h2>{photosOnly ? product.name : 'Product images'}</h2>
      <p>Choose up to six JPG, PNG or WebP images, 5 MB each. The primary photo appears in the shop.</p>
      <label className="photo-picker">
        <span>＋ {photos.length===6?'Gallery full':'Upload images'} · {photos.length}/6</span>
        <input aria-label="Upload product images" type="file" accept="image/jpeg,image/png,image/webp"
          multiple disabled={!!busy || photos.length===6} onChange={choose}/>
      </label>
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="photo-grid">{photos.map((src,i)=><article key={src}>
        <img src={src} alt={'Product photo '+(i+1)} />
        {i===0?<strong>Primary</strong>:<button type="button" disabled={!!busy}
          onClick={()=>setPhotos([src,...photos.filter(p=>p!==src)])}>Make primary</button>}
        <div><label className="photo-replace">Replace
          <input type="file" aria-label={'Replace photo '+(i+1)} disabled={!!busy}
            accept="image/jpeg,image/png,image/webp" onChange={event=>choose(event,i)}/>
        </label>
        <button type="button" disabled={!!busy} onClick={()=>setPhotos(photos.filter(p=>p!==src))}>Remove</button></div>
      </article>)}</div>
      <small>Save to publish your changes. Removing a photo detaches it from this product.</small>
      {photosOnly && <div className="manage-tools">
        <button className="btn jp-btn" disabled={!!busy}>{busy || 'Save photos'}</button>
        <Link to={back}>Cancel</Link>
      </div>}
    </section>
  </form>;
}
